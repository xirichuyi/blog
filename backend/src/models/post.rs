use chrono::{DateTime, Utc};
use serde::{Deserialize, Deserializer, Serialize};

#[derive(Debug, Clone, Default)]
pub enum NullablePatch<T> {
    #[default]
    Missing,
    Null,
    Value(T),
}

impl<'de, T> Deserialize<'de> for NullablePatch<T>
where
    T: Deserialize<'de>,
{
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        Option::<T>::deserialize(deserializer)
            .map(|value| value.map(Self::Value).unwrap_or(Self::Null))
    }
}

impl<T> NullablePatch<T> {
    pub fn resolve(self, current: Option<T>) -> Option<T> {
        match self {
            Self::Missing => current,
            Self::Null => None,
            Self::Value(value) => Some(value),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Post {
    pub id: i64,
    pub title: String,
    pub cover_url: Option<String>,
    pub content: String,
    pub category_name: Option<String>,
    pub category_id: Option<i64>,
    pub status: i32,
    pub post_images: Option<String>, // JSON array of image URLs
    #[serde(default)]
    #[sqlx(skip)]
    pub tags: Vec<super::tag::Tag>, // 文章标签列表
    /// 是否设置了访问密码。密码哈希本身从不离开数据库层。
    #[serde(default)]
    pub locked: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Post {
    /// 公开接口使用：加密文章只保留标题、封面、分类等展示信息，去掉正文和
    /// 正文里的图片地址。未加密的文章原样返回。
    pub fn redacted(mut self) -> Self {
        if self.locked {
            self.content = String::new();
            self.post_images = None;
        }
        self
    }
}

/// 站内搜索索引里的一篇文章：完整的 Markdown 正文，供前端建立全文索引。
/// 访客拿到的加密文章只有标题、分类和标签，正文为空。
#[derive(Debug, Clone, Serialize)]
pub struct SearchDocument {
    pub id: i64,
    pub title: String,
    pub content: String,
    pub category_name: Option<String>,
    pub tags: Vec<String>,
    pub status: i32,
    pub locked: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[repr(i32)]
pub enum PostStatus {
    Draft = 0,
    Published = 1,
    Deleted = 2,
    Private = 3,
}

impl<'de> serde::Deserialize<'de> for PostStatus {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        use serde::de::Error;

        struct PostStatusVisitor;

        impl<'de> serde::de::Visitor<'de> for PostStatusVisitor {
            type Value = PostStatus;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("a string or integer representing PostStatus")
            }

            fn visit_str<E>(self, value: &str) -> Result<PostStatus, E>
            where
                E: Error,
            {
                match value {
                    "Draft" => Ok(PostStatus::Draft),
                    "Published" => Ok(PostStatus::Published),
                    "Deleted" => Ok(PostStatus::Deleted),
                    "Private" => Ok(PostStatus::Private),
                    "0" => Ok(PostStatus::Draft),
                    "1" => Ok(PostStatus::Published),
                    "2" => Ok(PostStatus::Deleted),
                    "3" => Ok(PostStatus::Private),
                    _ => Err(Error::unknown_variant(
                        value,
                        &[
                            "Draft",
                            "Published",
                            "Deleted",
                            "Private",
                            "0",
                            "1",
                            "2",
                            "3",
                        ],
                    )),
                }
            }

            fn visit_i64<E>(self, value: i64) -> Result<PostStatus, E>
            where
                E: Error,
            {
                match value {
                    0 => Ok(PostStatus::Draft),
                    1 => Ok(PostStatus::Published),
                    2 => Ok(PostStatus::Deleted),
                    3 => Ok(PostStatus::Private),
                    _ => Err(Error::invalid_value(
                        serde::de::Unexpected::Signed(value),
                        &"0, 1, 2, or 3",
                    )),
                }
            }

            fn visit_u64<E>(self, value: u64) -> Result<PostStatus, E>
            where
                E: Error,
            {
                self.visit_i64(value as i64)
            }
        }

        deserializer.deserialize_any(PostStatusVisitor)
    }
}

impl From<i32> for PostStatus {
    fn from(value: i32) -> Self {
        match value {
            0 => PostStatus::Draft,
            1 => PostStatus::Published,
            2 => PostStatus::Deleted,
            3 => PostStatus::Private,
            _ => PostStatus::Draft,
        }
    }
}

impl From<PostStatus> for i32 {
    fn from(status: PostStatus) -> Self {
        status as i32
    }
}

#[derive(Debug, Deserialize)]
pub struct CreatePostRequest {
    pub title: String,
    pub cover_url: Option<String>,
    pub content: String,
    pub category_id: Option<i64>,
    pub status: Option<PostStatus>,
    pub post_images: Option<Vec<String>>,
    #[serde(default)]
    pub tag_ids: Option<Vec<i64>>,
    /// 访问密码明文；空或缺省表示不加密。
    #[serde(default)]
    pub password: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UnlockPostRequest {
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePostRequest {
    pub title: Option<String>,
    #[serde(default)]
    pub cover_url: NullablePatch<String>,
    pub content: Option<String>,
    #[serde(default)]
    pub category_id: NullablePatch<i64>,
    pub status: Option<PostStatus>,
    #[serde(default)]
    pub post_images: NullablePatch<Vec<String>>,
    #[serde(default)]
    pub tag_ids: Option<Vec<i64>>,
    /// 缺省 = 保持现状；null 或空串 = 取消加密；字符串 = 设置新密码。
    #[serde(default)]
    pub password: NullablePatch<String>,
}

/// 归档页的一行：标题、日期、分类和标签，没有正文摘要和图片列表。
#[derive(Debug, Clone, Serialize)]
pub struct ArchiveEntry {
    pub id: i64,
    pub title: String,
    pub cover_url: Option<String>,
    pub category_name: Option<String>,
    pub tags: Vec<String>,
    pub status: i32,
    pub locked: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct AdjacentPost {
    pub id: i64,
    pub title: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AdjacentPosts {
    pub newer: Option<AdjacentPost>,
    pub older: Option<AdjacentPost>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PostListQuery {
    pub page: Option<u32>,
    pub page_size: Option<u32>,
    pub category_id: Option<i64>,
    pub status: Option<PostStatus>,
    pub tag_id: Option<i64>,
    /// 仅后台置为 true：列表返回加密文章的摘要。
    /// 不接受来自查询字符串的值。
    #[serde(skip)]
    pub reveal_locked: bool,
}

impl Default for PostListQuery {
    fn default() -> Self {
        Self {
            page: Some(1),
            page_size: Some(10),
            category_id: None,
            status: None,
            tag_id: None,
            reveal_locked: false,
        }
    }
}
