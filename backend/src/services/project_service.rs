use crate::database::Database;
use crate::models::{CreateProjectRequest, Project, ProjectRow, UpdateProjectRequest};
use crate::utils::error::{AppError, Result};
use sqlx::AssertSqlSafe;

const PROJECT_COLUMNS: &str =
    "id, name, description, url, tags, section, sort_order, created_at, updated_at";

/// The sections of the projects page: 自建项目 and 常用网址.
const SECTIONS: [&str; 2] = ["project", "link"];

pub struct ProjectService {
    database: Database,
}

impl ProjectService {
    pub fn new(database: Database) -> Self {
        Self { database }
    }

    pub async fn list(&self) -> Result<Vec<Project>> {
        let rows = sqlx::query_as::<_, ProjectRow>(AssertSqlSafe(format!(
            "SELECT {PROJECT_COLUMNS} FROM projects ORDER BY section DESC, sort_order, id"
        )))
        .fetch_all(self.database.pool())
        .await?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    pub async fn get(&self, id: i64) -> Result<Project> {
        sqlx::query_as::<_, ProjectRow>(AssertSqlSafe(format!(
            "SELECT {PROJECT_COLUMNS} FROM projects WHERE id = ?"
        )))
        .bind(id)
        .fetch_optional(self.database.pool())
        .await?
        .map(Into::into)
        .ok_or_else(|| AppError::NotFound("Project not found".to_string()))
    }

    pub async fn create(&self, request: CreateProjectRequest) -> Result<Project> {
        let fields = validate(
            &request.name,
            &request.description,
            &request.url,
            &request.tags,
        )?;
        let section = request.section.as_deref().unwrap_or("project");
        if !SECTIONS.contains(&section) {
            return Err(AppError::BadRequest(
                "Section must be project or link".to_string(),
            ));
        }
        let sort_order = match request.sort_order {
            Some(value) => value,
            None => {
                sqlx::query_scalar::<_, i64>(
                    "SELECT COALESCE(MAX(sort_order), 0) + 10 FROM projects WHERE section = ?",
                )
                .bind(section)
                .fetch_one(self.database.pool())
                .await?
            }
        };
        let result = sqlx::query(
            "INSERT INTO projects (name, description, url, tags, section, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(fields.name)
        .bind(fields.description)
        .bind(fields.url)
        .bind(fields.tags)
        .bind(section)
        .bind(sort_order)
        .execute(self.database.pool())
        .await?;
        self.get(result.last_insert_rowid()).await
    }

    pub async fn update(&self, id: i64, request: UpdateProjectRequest) -> Result<Project> {
        let current = self.get(id).await?;
        let name = request.name.unwrap_or(current.name);
        let description = request.description.unwrap_or(current.description);
        let url = request.url.unwrap_or(current.url);
        let tags = request.tags.unwrap_or(current.tags);
        let fields = validate(&name, &description, &url, &tags)?;
        sqlx::query(
            "UPDATE projects SET name = ?, description = ?, url = ?, tags = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        )
        .bind(fields.name)
        .bind(fields.description)
        .bind(fields.url)
        .bind(fields.tags)
        .bind(request.sort_order.unwrap_or(current.sort_order))
        .bind(id)
        .execute(self.database.pool())
        .await?;
        self.get(id).await
    }

    pub async fn delete(&self, id: i64) -> Result<()> {
        let result = sqlx::query("DELETE FROM projects WHERE id = ?")
            .bind(id)
            .execute(self.database.pool())
            .await?;
        if result.rows_affected() == 0 {
            return Err(AppError::NotFound("Project not found".to_string()));
        }
        Ok(())
    }
}

struct ProjectFields {
    name: String,
    description: String,
    url: String,
    tags: String,
}

fn validate(name: &str, description: &str, url: &str, tags: &[String]) -> Result<ProjectFields> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err(AppError::BadRequest(
            "Project name is required (at most 80 characters)".to_string(),
        ));
    }
    let description = description.trim();
    if description.chars().count() > 500 {
        return Err(AppError::BadRequest(
            "Project description is too long".to_string(),
        ));
    }
    let url = url.trim();
    if !valid_link(url) {
        return Err(AppError::BadRequest(
            "Link must be a site path such as /tools/2fa or an http(s) URL".to_string(),
        ));
    }
    let tags: Vec<&str> = tags
        .iter()
        .map(|tag| tag.trim())
        .filter(|tag| !tag.is_empty())
        .collect();
    if tags.len() > 8 || tags.iter().any(|tag| tag.chars().count() > 20) {
        return Err(AppError::BadRequest(
            "At most 8 tags of 20 characters each".to_string(),
        ));
    }
    Ok(ProjectFields {
        name: name.to_string(),
        description: description.to_string(),
        url: url.to_string(),
        tags: serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string()),
    })
}

/// Empty, a same-site path (never protocol-relative), or an http(s) URL.
fn valid_link(url: &str) -> bool {
    if url.is_empty() {
        return true;
    }
    if url.len() > 500 || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    if let Some(rest) = url.strip_prefix('/') {
        return !rest.starts_with('/') && !rest.starts_with('\\');
    }
    url.starts_with("https://") || url.starts_with("http://")
}

#[cfg(test)]
mod tests {
    use super::valid_link;

    #[test]
    fn project_links_are_site_paths_or_web_urls() {
        for ok in [
            "",
            "/tools/2fa",
            "https://bill.chuyi.uk/",
            "http://a.example/x?y=1",
        ] {
            assert!(valid_link(ok), "{ok}");
        }
        for bad in [
            "//evil.example",
            "/\\evil.example",
            "javascript:alert(1)",
            "data:text/html,x",
            "tools/2fa",
            "https://a.example/ x",
        ] {
            assert!(!valid_link(bad), "{bad}");
        }
    }
}
