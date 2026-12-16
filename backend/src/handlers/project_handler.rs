use crate::models::{ApiResponse, CreateProjectRequest, Project, UpdateProjectRequest};
use crate::services::Services;
use crate::utils::error::ApiResult;
use axum::{
    extract::{Path, State},
    Json,
};

pub async fn list(State(services): State<Services>) -> ApiResult<Vec<Project>> {
    Ok(Json(ApiResponse::success(services.project.list().await?)))
}

pub async fn create(
    State(services): State<Services>,
    Json(request): Json<CreateProjectRequest>,
) -> ApiResult<Project> {
    Ok(Json(ApiResponse::success(
        services.project.create(request).await?,
    )))
}

pub async fn update(
    State(services): State<Services>,
    Path(id): Path<i64>,
    Json(request): Json<UpdateProjectRequest>,
) -> ApiResult<Project> {
    Ok(Json(ApiResponse::success(
        services.project.update(id, request).await?,
    )))
}

pub async fn delete_project(
    State(services): State<Services>,
    Path(id): Path<i64>,
) -> ApiResult<()> {
    services.project.delete(id).await?;
    Ok(Json(ApiResponse::success(())))
}
