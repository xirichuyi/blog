use axum::body::to_bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::Json;
use chuyi_uk_back::config::S3Config;
use chuyi_uk_back::database::repositories::{PostRepository, TagRepository};
use chuyi_uk_back::database::Database;
use chuyi_uk_back::handlers::post_handler;
use chuyi_uk_back::models::{
    ApiResponse, CreatePostRequest, CreateProjectRequest, CreateTagRequest, NullablePatch,
    PostListQuery, PostStatus, UpdatePostRequest,
};
use chuyi_uk_back::services::post_service::UnlockOutcome;
use chuyi_uk_back::services::{PostService, ProjectService, Services};
use chuyi_uk_back::utils::R2Storage;
use sqlx::sqlite::SqlitePoolOptions;
use std::sync::Arc;

async fn setup_test_db() -> Database {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("create test database");
    let database = Database {
        pool: Arc::new(pool),
    };
    database.migrate().await.expect("run migrations");
    database
}

fn post_service(database: Database) -> PostService {
    let r2 = Arc::new(R2Storage::new(&S3Config::default()));
    PostService::new(database, r2)
}

fn create_request(title: &str, tag_ids: Option<Vec<i64>>) -> CreatePostRequest {
    CreatePostRequest {
        title: title.to_string(),
        cover_url: None,
        content: "content".to_string(),
        category_id: None,
        status: Some(PostStatus::Published),
        post_images: None,
        tag_ids,
        password: None,
    }
}

#[test]
fn nullable_fields_distinguish_missing_null_and_value() {
    let missing: UpdatePostRequest = serde_json::from_str("{}").expect("deserialize missing");
    assert!(matches!(missing.cover_url, NullablePatch::Missing));

    let null: UpdatePostRequest =
        serde_json::from_str(r#"{"cover_url":null}"#).expect("deserialize null");
    assert!(matches!(null.cover_url, NullablePatch::Null));

    let value: UpdatePostRequest =
        serde_json::from_str(r#"{"cover_url":"/cover.webp"}"#).expect("deserialize value");
    assert!(matches!(
        value.cover_url,
        NullablePatch::Value(ref url) if url == "/cover.webp"
    ));
}

#[tokio::test]
async fn invalid_tags_roll_back_new_post() {
    let database = setup_test_db().await;
    let service = post_service(database.clone());

    let result = service
        .create_post(create_request("must roll back", Some(vec![99_999])))
        .await;
    assert!(result.is_err());

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM posts")
        .fetch_one(database.pool())
        .await
        .expect("count posts");
    assert_eq!(count, 0);
}

#[tokio::test]
async fn create_post_failure_uses_http_error_and_the_shared_envelope() {
    let database = setup_test_db().await;
    let storage = Arc::new(R2Storage::new(&S3Config::default()));
    let services = Services::new(database.clone(), storage, None);
    database.pool().close().await;

    let error = post_handler::create_post(State(services), Json(create_request("must fail", None)))
        .await
        .expect_err("unavailable database must fail the request");
    let response = error.into_response();
    assert_eq!(response.status(), StatusCode::INTERNAL_SERVER_ERROR);

    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let envelope: ApiResponse<serde_json::Value> = serde_json::from_slice(&body).unwrap();
    assert_eq!(envelope.code, 500);
    assert_eq!(envelope.message, "Database error");
    assert!(envelope.data.is_none());
}

#[tokio::test]
async fn update_can_clear_nullable_fields_and_save_tags_atomically() {
    let database = setup_test_db().await;
    let service = post_service(database.clone());
    let tag = TagRepository::create(
        database.pool(),
        CreateTagRequest {
            name: "rust".to_string(),
        },
    )
    .await
    .expect("create tag");

    let mut request = create_request("clear fields", None);
    request.cover_url = Some("https://assets.example.com/covers/cover.webp".to_string());
    let post = service.create_post(request).await.expect("create post");

    service
        .update_post(
            post.id,
            UpdatePostRequest {
                title: None,
                cover_url: NullablePatch::Null,
                content: None,
                category_id: NullablePatch::Null,
                status: None,
                post_images: NullablePatch::Null,
                tag_ids: Some(vec![tag.id]),
                password: NullablePatch::Missing,
            },
        )
        .await
        .expect("update post")
        .expect("post exists");

    let updated = PostRepository::get_by_id_with_complete_info(database.pool(), post.id)
        .await
        .expect("load post")
        .expect("post exists");
    assert_eq!(updated.cover_url, None);
    assert_eq!(updated.tags.len(), 1);
    assert_eq!(updated.tags[0].id, tag.id);
}

#[tokio::test]
async fn adjacent_posts_use_stable_timestamp_and_id_ordering() {
    let database = setup_test_db().await;
    let service = post_service(database);
    let first = service
        .create_post(create_request("first", None))
        .await
        .expect("first");
    let middle = service
        .create_post(create_request("middle", None))
        .await
        .expect("middle");
    let last = service
        .create_post(create_request("last", None))
        .await
        .expect("last");

    let adjacent = service
        .get_adjacent_posts(middle.id)
        .await
        .expect("load adjacent")
        .expect("published post");
    assert_eq!(adjacent.newer.expect("newer").id, last.id);
    assert_eq!(adjacent.older.expect("older").id, first.id);
}

#[tokio::test]
async fn updating_content_tracks_removed_images() {
    let database = setup_test_db().await;
    let service = post_service(database.clone());
    let image_url = "https://assets.example.com/images/old.webp";

    let mut request = create_request("image lifecycle", None);
    request.content = format!("Before\n\n![old]({image_url})");
    let post = service.create_post(request).await.expect("create post");
    assert_eq!(
        serde_json::from_str::<Vec<String>>(post.post_images.as_deref().expect("tracked images"))
            .expect("valid image list"),
        vec![image_url]
    );

    service
        .update_post(
            post.id,
            UpdatePostRequest {
                title: None,
                cover_url: NullablePatch::Missing,
                content: Some("No images remain.".to_string()),
                category_id: NullablePatch::Missing,
                status: None,
                post_images: NullablePatch::Missing,
                tag_ids: None,
                password: NullablePatch::Missing,
            },
        )
        .await
        .expect("update post")
        .expect("post exists");

    let updated = PostRepository::get_by_id(database.pool(), post.id)
        .await
        .expect("load post")
        .expect("post exists");
    assert_eq!(updated.post_images.as_deref(), Some("[]"));
}

#[tokio::test]
async fn saving_undoing_and_deleting_posts_never_delete_shared_media() {
    use axum::{routing::any, Router};
    use std::sync::atomic::{AtomicUsize, Ordering};

    let deletes = Arc::new(AtomicUsize::new(0));
    let observed = deletes.clone();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let endpoint = format!("http://{}", listener.local_addr().unwrap());
    let app = Router::new().fallback(any(move |method: axum::http::Method| {
        let observed = observed.clone();
        async move {
            if method == axum::http::Method::DELETE {
                observed.fetch_add(1, Ordering::SeqCst);
            }
            StatusCode::NO_CONTENT
        }
    }));
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let storage = Arc::new(R2Storage::new(&S3Config {
        enabled: true,
        endpoint,
        bucket: "test-media".into(),
        access_key: "test".into(),
        secret_key: "test".into(),
        region: "auto".into(),
        public_url: "https://assets.example.com".into(),
    }));
    let service = PostService::new(setup_test_db().await, storage);
    let url = "https://assets.example.com/images/shared.webp";
    let content = format!(
        ":::gallery\n![5](<{url}>)\n![6](<https://assets.example.com/images/other.jpg>)\n:::"
    );
    let mut request = create_request("first", None);
    request.cover_url = Some(url.into());
    request.content = content.clone();
    let first = service.create_post(request).await.unwrap();
    let mut request = create_request("also uses the same image", None);
    request.cover_url = Some(url.into());
    request.content = content.clone();
    let second = service.create_post(request).await.unwrap();

    let patch = serde_json::from_value(
        serde_json::json!({"content": "temporarily removed", "cover_url": null}),
    )
    .unwrap();
    let saved = service.update_post(first.id, patch).await.unwrap().unwrap();
    assert_eq!(saved.post_images.as_deref(), Some("[]"));
    assert_eq!(
        deletes.load(Ordering::SeqCst),
        0,
        "saving must not destroy an image needed by undo or another post"
    );

    let patch = serde_json::from_value(serde_json::json!({"content": content})).unwrap();
    let restored = service.update_post(first.id, patch).await.unwrap().unwrap();
    assert!(restored.post_images.unwrap().contains(url));
    assert!(service.delete_post(second.id).await.unwrap());
    assert_eq!(
        deletes.load(Ordering::SeqCst),
        0,
        "deleting an article must not delete shared media"
    );
    assert!(service.get_post_detail(first.id).await.unwrap().is_some());
    server.abort();
}

fn password_patch(json: &str) -> UpdatePostRequest {
    serde_json::from_str(json).expect("deserialize password patch")
}

#[tokio::test]
async fn locked_posts_hide_content_until_the_password_matches() {
    let database = setup_test_db().await;
    let service = post_service(database.clone());

    let mut request = create_request("locked title", None);
    request.content = "secret body ![img](https://assets.example.com/a.webp)".to_string();
    request.password = Some("open sesame".to_string());
    let post = service.create_post(request).await.expect("create post");
    assert!(post.locked);

    // The stored value is a salted hash, never the password itself.
    let stored: String = sqlx::query_scalar("SELECT password_hash FROM posts WHERE id = ?")
        .bind(post.id)
        .fetch_one(database.pool())
        .await
        .expect("read hash");
    assert!(!stored.contains("open sesame"));

    // Public detail: title stays, body and image URLs are withheld.
    let detail = service
        .get_post_detail(post.id)
        .await
        .expect("load post")
        .expect("post exists")
        .redacted();
    assert_eq!(detail.title, "locked title");
    assert!(detail.locked);
    assert!(detail.content.is_empty());
    assert!(detail.post_images.is_none());
    let json = serde_json::to_string(&detail).expect("serialize post");
    assert!(!json.contains("secret") && !json.contains("password_hash"));

    // The public list never sees the body; the admin list does.
    let public = PostListQuery {
        status: Some(PostStatus::Published),
        ..Default::default()
    };
    let (listed, _) = service.list_posts(public).await.expect("list");
    assert!(listed[0].locked && listed[0].content.is_empty() && listed[0].post_images.is_none());
    let admin = PostListQuery {
        reveal_locked: true,
        ..Default::default()
    };
    let (admin_listed, admin_total) = service.list_posts(admin).await.expect("admin list");
    assert_eq!(admin_total, 1);
    assert!(admin_listed[0].content.contains("secret"));

    // Unlocking.
    assert!(matches!(
        service
            .unlock_post(post.id, "wrong".to_string())
            .await
            .expect("unlock"),
        UnlockOutcome::WrongPassword
    ));
    match service
        .unlock_post(post.id, "open sesame".to_string())
        .await
        .expect("unlock")
    {
        UnlockOutcome::Unlocked(full) => assert!(full.content.contains("secret body")),
        _ => panic!("the correct password must unlock the post"),
    }
    assert!(matches!(
        service
            .unlock_post(post.id + 100, "open sesame".to_string())
            .await
            .expect("unlock"),
        UnlockOutcome::NotFound
    ));

    // An update that does not mention the password keeps the lock.
    service
        .update_post(post.id, password_patch(r#"{"title":"renamed"}"#))
        .await
        .expect("update")
        .expect("post exists");
    assert!(matches!(
        service
            .unlock_post(post.id, "wrong".to_string())
            .await
            .expect("unlock"),
        UnlockOutcome::WrongPassword
    ));

    // Changing the password invalidates the old one.
    let changed = service
        .update_post(post.id, password_patch(r#"{"password":"new pass"}"#))
        .await
        .expect("update")
        .expect("post exists");
    assert!(changed.locked);
    assert!(matches!(
        service
            .unlock_post(post.id, "open sesame".to_string())
            .await
            .expect("unlock"),
        UnlockOutcome::WrongPassword
    ));

    // null removes the lock; drafts stay unreachable through unlock.
    let opened = service
        .update_post(post.id, password_patch(r#"{"password":null}"#))
        .await
        .expect("update")
        .expect("post exists");
    assert!(!opened.locked);
    let detail = service
        .get_post_detail(post.id)
        .await
        .expect("load")
        .expect("exists")
        .redacted();
    assert!(detail.content.contains("secret body"));

    service
        .update_post(
            post.id,
            password_patch(r#"{"password":"again","status":"Draft"}"#),
        )
        .await
        .expect("update")
        .expect("post exists");
    assert!(matches!(
        service
            .unlock_post(post.id, "again".to_string())
            .await
            .expect("unlock"),
        UnlockOutcome::NotFound
    ));
}

#[tokio::test]
async fn search_documents_never_reveal_what_a_visitor_cannot_read() {
    let database = setup_test_db().await;
    let service = post_service(database.clone());

    let mut public = create_request("公开文章", None);
    public.content = "搜索引擎的全文索引".to_string();
    service
        .create_post(public)
        .await
        .expect("create public post");

    let mut locked = create_request("加锁文章", None);
    locked.content = "只有密码才能看到的正文".to_string();
    locked.password = Some("open sesame".to_string());
    service
        .create_post(locked)
        .await
        .expect("create locked post");

    let mut draft = create_request("草稿文章", None);
    draft.status = Some(PostStatus::Draft);
    draft.content = "还没写完".to_string();
    service.create_post(draft).await.expect("create draft");

    // Visitors: published posts only, a locked one without its body.
    let visible = service.search_documents(false).await.expect("public index");
    let titles: Vec<&str> = visible.iter().map(|doc| doc.title.as_str()).collect();
    assert_eq!(titles.len(), 2);
    assert!(titles.contains(&"公开文章") && titles.contains(&"加锁文章"));
    let sealed = visible
        .iter()
        .find(|doc| doc.locked)
        .expect("locked post listed");
    assert!(sealed.content.is_empty());
    let json = serde_json::to_string(&visible).expect("serialize index");
    assert!(!json.contains("只有密码") && !json.contains("还没写完") && !json.contains("password"));
    assert!(json.contains("搜索引擎的全文索引"));

    // The owner: drafts too, and every body.
    let everything = service.search_documents(true).await.expect("admin index");
    assert_eq!(everything.len(), 3);
    let json = serde_json::to_string(&everything).expect("serialize admin index");
    assert!(json.contains("只有密码") && json.contains("还没写完"));

    // The archive lists the same posts, one line each and never a body.
    let archive = service.archive(false).await.expect("public archive");
    assert_eq!(archive.len(), 2);
    assert!(archive
        .iter()
        .any(|entry| entry.locked && entry.title == "加锁文章"));
    let json = serde_json::to_string(&archive).expect("serialize archive");
    assert!(!json.contains("content") && !json.contains("草稿文章"));
    let all = service.archive(true).await.expect("admin archive");
    assert_eq!(all.len(), 3);
    assert!(all
        .iter()
        .any(|entry| entry.status == PostStatus::Draft as i32));
}

#[tokio::test]
async fn bookmarked_sites_are_a_section_of_their_own_on_the_projects_page() {
    let database = setup_test_db().await;
    let service = ProjectService::new(database);
    let request = |name: &str, section: Option<&str>| CreateProjectRequest {
        name: name.to_string(),
        description: String::new(),
        url: "https://a.example/".to_string(),
        tags: vec![],
        section: section.map(str::to_string),
        sort_order: None,
    };

    // The migration brings the sites that were hard-coded in the front end.
    let seeded = service.list().await.expect("list");
    assert!(seeded
        .iter()
        .any(|p| p.section == "link" && p.name == "Cloudflare"));
    assert!(seeded
        .iter()
        .any(|p| p.section == "project" && p.name.starts_with("OCI Pilot")));

    // A new entry goes last in its own section; a project by default.
    let site = service
        .create(request("新网址", Some("link")))
        .await
        .expect("create site");
    let project = service
        .create(request("新项目", None))
        .await
        .expect("create project");
    assert_eq!(project.section, "project");
    let last = |section: &str, list: &[chuyi_uk_back::models::Project]| {
        list.iter()
            .filter(|p| p.section == section)
            .max_by_key(|p| p.sort_order)
            .map(|p| p.id)
    };
    let list = service.list().await.expect("list");
    assert_eq!(last("link", &list), Some(site.id));
    assert_eq!(last("project", &list), Some(project.id));

    assert!(service.create(request("x", Some("other"))).await.is_err());
}

#[tokio::test]
async fn concurrent_saves_wait_for_each_other_instead_of_failing() {
    // A file database through the application's own pool, which has several
    // connections; the other tests use one in-memory connection.
    let path = std::env::temp_dir().join(format!("blog-test-{}.db", uuid::Uuid::new_v4()));
    let database = Database::new(&format!("sqlite:{}", path.display()))
        .await
        .expect("open file database");
    database.migrate().await.expect("run migrations");
    let service = Arc::new(post_service(database.clone()));
    let post = service
        .create_post(create_request("saved many times", None))
        .await
        .expect("create post");

    // Each save reads the post and then writes it, in one transaction.
    let saves = (0..24).map(|n| {
        let service = Arc::clone(&service);
        tokio::spawn(async move {
            service
                .update_post(
                    post.id,
                    UpdatePostRequest {
                        title: Some(format!("title {n}")),
                        cover_url: NullablePatch::Missing,
                        content: Some(format!("body {n}")),
                        category_id: NullablePatch::Missing,
                        status: None,
                        post_images: NullablePatch::Missing,
                        tag_ids: Some(vec![]),
                        password: NullablePatch::Missing,
                    },
                )
                .await
        })
    });
    for save in saves.collect::<Vec<_>>() {
        save.await
            .expect("save task")
            .expect("a concurrent save must not fail with a locked database");
    }

    database.pool().close().await;
    for suffix in ["", "-wal", "-shm"] {
        let _ = std::fs::remove_file(format!("{}{suffix}", path.display()));
    }
}
