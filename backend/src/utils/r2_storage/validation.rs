//! What an upload may be: file types, sizes, object keys and the parts of a multipart upload.
use super::{
    CompletedUploadPart, ListedPart, MAX_PARTS, MAX_VIDEO_SIZE, MIN_PART_SIZE, TARGET_PART_SIZE,
};
use crate::utils::error::{AppError, Result};
use chrono::Utc;
use std::collections::HashSet;
use std::path::Path;
use uuid::Uuid;

pub(super) fn validate_image(file_name: &str, content_type: &str, file_size: u64) -> Result<()> {
    const MAX_IMAGE_SIZE: u64 = 10 * 1024 * 1024;
    if file_size == 0 || file_size > MAX_IMAGE_SIZE {
        return Err(AppError::BadRequest(
            "Image must be between 1 byte and 10 MiB".to_string(),
        ));
    }
    let extension = image_extension(file_name)?;
    let expected = match extension.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => unreachable!(),
    };
    if content_type != expected {
        return Err(AppError::BadRequest(
            "The image extension and content type do not match".to_string(),
        ));
    }
    Ok(())
}

fn image_extension(file_name: &str) -> Result<String> {
    let extension = Path::new(file_name)
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .ok_or_else(|| AppError::BadRequest("Image file has no extension".to_string()))?;
    match extension.as_str() {
        "jpg" | "jpeg" | "png" | "gif" | "webp" => Ok(extension),
        _ => Err(AppError::BadRequest(format!(
            "Unsupported image extension: {extension}"
        ))),
    }
}

pub(super) fn image_key(file_name: &str) -> Result<String> {
    Ok(format!(
        "images/{}/{}.{}",
        Utc::now().format("%Y/%m"),
        Uuid::new_v4(),
        image_extension(file_name)?
    ))
}

pub(super) fn validate_video(file_name: &str, content_type: &str, file_size: u64) -> Result<()> {
    if file_size == 0 || file_size > MAX_VIDEO_SIZE {
        return Err(AppError::BadRequest(
            "Video must be between 1 byte and 20 GiB".to_string(),
        ));
    }

    let extension = video_extension(file_name)?;
    let content_type_allowed = matches!(
        content_type,
        "video/mp4" | "video/webm" | "video/quicktime" | "video/x-m4v"
    );
    if !content_type_allowed {
        return Err(AppError::BadRequest(format!(
            "Unsupported video content type: {content_type}"
        )));
    }
    if extension == "webm" && content_type != "video/webm" {
        return Err(AppError::BadRequest(
            "The video extension and content type do not match".to_string(),
        ));
    }
    Ok(())
}

fn video_extension(file_name: &str) -> Result<String> {
    let extension = Path::new(file_name)
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .ok_or_else(|| AppError::BadRequest("Video file has no extension".to_string()))?;
    match extension.as_str() {
        "mp4" | "m4v" | "mov" | "webm" => Ok(match extension.as_str() {
            "m4v" => "mp4".to_string(),
            _ => extension,
        }),
        _ => Err(AppError::BadRequest(format!(
            "Unsupported video extension: {extension}"
        ))),
    }
}

pub(super) fn video_key(file_name: &str) -> Result<String> {
    let extension = video_extension(file_name)?;
    Ok(format!(
        "videos/{}/{}.{}",
        Utc::now().format("%Y/%m"),
        Uuid::new_v4(),
        extension
    ))
}

pub(super) fn validate_book_file(
    file_name: &str,
    content_type: &str,
    file_size: u64,
) -> Result<()> {
    const MAX_BOOK_SIZE: u64 = 2 * 1024 * 1024 * 1024;
    if file_size == 0 || file_size > MAX_BOOK_SIZE {
        return Err(AppError::BadRequest(
            "Book file must be between 1 byte and 2 GiB".to_string(),
        ));
    }
    let extension = book_extension(file_name)?;
    let expected_type = match extension.as_str() {
        "pdf" => "application/pdf",
        "epub" => "application/epub+zip",
        "mobi" | "azw3" => "application/octet-stream",
        _ => unreachable!(),
    };
    if content_type != expected_type && content_type != "application/octet-stream" {
        return Err(AppError::BadRequest(format!(
            "Unsupported book content type: {content_type}"
        )));
    }
    Ok(())
}

fn book_extension(file_name: &str) -> Result<String> {
    let extension = Path::new(file_name)
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .ok_or_else(|| AppError::BadRequest("Book file has no extension".to_string()))?;
    match extension.as_str() {
        "pdf" | "epub" | "mobi" | "azw3" => Ok(extension),
        _ => Err(AppError::BadRequest(format!(
            "Unsupported book extension: {extension}"
        ))),
    }
}

pub(super) fn book_key(book_id: i64, file_name: &str) -> Result<String> {
    if book_id <= 0 {
        return Err(AppError::BadRequest("Invalid book ID".to_string()));
    }
    Ok(format!(
        "books/{book_id}/{}.{}",
        Uuid::new_v4(),
        book_extension(file_name)?
    ))
}

pub(super) fn choose_part_size(file_size: u64) -> u64 {
    let minimum_for_part_limit = file_size.div_ceil(MAX_PARTS);
    let rounded_minimum = minimum_for_part_limit.div_ceil(MIN_PART_SIZE) * MIN_PART_SIZE;
    TARGET_PART_SIZE.max(rounded_minimum)
}

pub(super) fn validate_upload_reference(key: &str, upload_id: &str) -> Result<()> {
    validate_object_key(key)?;
    if !(key.starts_with("videos/") || key.starts_with("books/")) {
        return Err(AppError::BadRequest("Invalid video object key".to_string()));
    }

    let upload_id_is_safe = !upload_id.is_empty()
        && upload_id.len() <= 1_024
        && upload_id.chars().all(|character| {
            character.is_ascii_alphanumeric()
                || matches!(character, '-' | '_' | '.' | '~' | '+' | '/' | '=')
        });
    if !upload_id_is_safe {
        return Err(AppError::BadRequest(
            "Invalid multipart upload ID".to_string(),
        ));
    }
    Ok(())
}

pub(super) fn validate_object_key(key: &str) -> Result<()> {
    let is_safe = key.len() <= 256
        && !key
            .split('/')
            .any(|segment| segment.is_empty() || segment == "..")
        && key.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '/' | '-' | '_' | '.')
        });
    if is_safe {
        Ok(())
    } else {
        Err(AppError::BadRequest("Invalid R2 object key".to_string()))
    }
}

pub(super) fn validate_completed_parts(
    parts: &[CompletedUploadPart],
    file_size: u64,
) -> Result<()> {
    let expected_count = file_size.div_ceil(choose_part_size(file_size)) as usize;
    if parts.len() != expected_count || expected_count == 0 || expected_count > MAX_PARTS as usize {
        return Err(AppError::BadRequest(
            "Multipart completion does not match the declared file size".to_string(),
        ));
    }
    for (index, part) in parts.iter().enumerate() {
        if part.part_number != (index + 1) as u32 || !valid_etag(&part.etag) {
            return Err(AppError::BadRequest(
                "Multipart completion contains invalid parts".to_string(),
            ));
        }
    }
    Ok(())
}

pub(super) fn validate_uploaded_subset(parts: &[ListedPart], file_size: u64) -> Result<()> {
    let expected_count = file_size.div_ceil(choose_part_size(file_size));
    let mut seen = HashSet::new();
    if expected_count == 0 || expected_count > MAX_PARTS {
        return Err(AppError::BadRequest(
            "Multipart upload has an invalid declared size".to_string(),
        ));
    }
    for part in parts {
        if part.part_number == 0
            || part.part_number as u64 > expected_count
            || !seen.insert(part.part_number)
            || !valid_etag(&part.etag)
        {
            return Err(AppError::BadRequest(
                "R2 returned invalid uploaded parts".to_string(),
            ));
        }
    }
    Ok(())
}

fn valid_etag(etag: &str) -> bool {
    !etag.is_empty()
        && etag.len() <= 128
        && etag
            .chars()
            .all(|character| character.is_ascii_hexdigit() || matches!(character, '-' | '"'))
}
