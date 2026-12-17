mod multipart;
mod signing;
mod validation;

use crate::config::S3Config;
use crate::utils::error::{AppError, Result};
use chrono::{DateTime, Utc};
use multipart::{abort_multipart, complete_multipart, initiate_multipart, list_uploaded_parts};
use serde::{Deserialize, Serialize};
use signing::{
    authorization_header, object_path, presign_put_object, presign_upload_part, sha256_hex,
};
use std::collections::HashSet;
use std::path::Path;
use std::time::Duration;
use validation::{
    book_key, choose_part_size, image_key, validate_book_file, validate_completed_parts,
    validate_image, validate_object_key, validate_upload_reference, validate_uploaded_subset,
    validate_video, video_key,
};

const MIN_PART_SIZE: u64 = 5 * 1024 * 1024;
const TARGET_PART_SIZE: u64 = 64 * 1024 * 1024;
const MAX_PARTS: u64 = 1_000;
const MAX_VIDEO_SIZE: u64 = 20 * 1024 * 1024 * 1024;
const IMAGE_UPLOAD_URL_TTL_SECONDS: u32 = 15 * 60;
const MULTIPART_UPLOAD_URL_TTL_SECONDS: u32 = 12 * 60 * 60;

#[derive(Clone)]
struct R2Client {
    endpoint: String,
    host: String,
    bucket: String,
    access_key: String,
    secret_key: String,
    region: String,
    public_url: String,
    http: reqwest::Client,
}

#[derive(Clone)]
pub struct R2Storage {
    client: Option<R2Client>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UploadPart {
    pub part_number: u32,
    pub upload_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UploadSession {
    pub mode: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upload_id: Option<String>,
    pub key: String,
    pub public_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upload_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part_size: Option<u64>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<UploadPart>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub completed_parts: Vec<CompletedUploadPart>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
pub struct CompletedUploadPart {
    pub part_number: u32,
    pub etag: String,
}

#[derive(Debug, Deserialize)]
struct InitiateMultipartUploadResult {
    #[serde(rename = "UploadId")]
    upload_id: String,
}

#[derive(Debug, Deserialize)]
struct ListPartsResult {
    #[serde(rename = "Part", default)]
    parts: Vec<ListedPart>,
}

#[derive(Debug, Clone, Deserialize)]
struct ListedPart {
    #[serde(rename = "PartNumber")]
    part_number: u32,
    #[serde(rename = "ETag")]
    etag: String,
}

struct RequestSignature<'a> {
    method: &'a str,
    path: &'a str,
    query: &'a str,
    canonical_headers: String,
    signed_headers: &'a str,
    payload_hash: &'a str,
    now: DateTime<Utc>,
}

impl R2Storage {
    pub fn new(config: &S3Config) -> Self {
        let client = config.enabled.then(|| {
            let endpoint = config.endpoint.trim_end_matches('/').to_string();
            let host = endpoint
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/')
                .to_string();
            R2Client {
                endpoint,
                host,
                bucket: config.bucket.clone(),
                access_key: config.access_key.clone(),
                secret_key: config.secret_key.clone(),
                region: config.region.clone(),
                public_url: config.public_url.trim_end_matches('/').to_string(),
                http: reqwest::Client::builder()
                    .connect_timeout(Duration::from_secs(10))
                    .timeout(Duration::from_secs(45))
                    .build()
                    .expect("build R2 HTTP client"),
            }
        });
        Self { client }
    }

    pub async fn begin_video_upload(
        &self,
        file_name: &str,
        content_type: &str,
        file_size: u64,
    ) -> Result<UploadSession> {
        validate_video(file_name, content_type, file_size)?;
        let key = video_key(file_name)?;
        self.begin_upload(key, content_type, file_size).await
    }

    pub async fn begin_book_upload(
        &self,
        book_id: i64,
        file_name: &str,
        content_type: &str,
        file_size: u64,
    ) -> Result<UploadSession> {
        validate_book_file(file_name, content_type, file_size)?;
        let key = book_key(book_id, file_name)?;
        self.begin_upload(key, content_type, file_size).await
    }

    pub async fn begin_image_upload(
        &self,
        file_name: &str,
        content_type: &str,
        file_size: u64,
    ) -> Result<UploadSession> {
        validate_image(file_name, content_type, file_size)?;
        let key = image_key(file_name)?;
        let client = self.client()?;
        Ok(UploadSession {
            mode: "single",
            upload_id: None,
            public_url: format!("{}/{}", client.public_url, key),
            upload_url: Some(presign_put_object(client, &key, content_type, Utc::now())),
            key,
            part_size: None,
            parts: Vec::new(),
            completed_parts: Vec::new(),
        })
    }

    async fn begin_upload(
        &self,
        key: String,
        content_type: &str,
        file_size: u64,
    ) -> Result<UploadSession> {
        let client = self.client()?;
        let upload_id = initiate_multipart(client, &key, content_type).await?;
        let part_size = choose_part_size(file_size);
        let part_count = file_size.div_ceil(part_size);
        let parts = (1..=part_count)
            .map(|part_number| UploadPart {
                part_number: part_number as u32,
                upload_url: presign_upload_part(
                    client,
                    &key,
                    &upload_id,
                    part_number as u32,
                    Utc::now(),
                    MULTIPART_UPLOAD_URL_TTL_SECONDS,
                ),
            })
            .collect();

        Ok(UploadSession {
            mode: "multipart",
            upload_id: Some(upload_id),
            public_url: format!("{}/{}", client.public_url, key),
            key,
            upload_url: None,
            part_size: Some(part_size),
            parts,
            completed_parts: Vec::new(),
        })
    }

    pub async fn resume_upload(
        &self,
        key: &str,
        upload_id: &str,
        file_size: u64,
    ) -> Result<UploadSession> {
        validate_upload_reference(key, upload_id)?;
        let client = self.client()?;
        let uploaded = list_uploaded_parts(client, key, upload_id).await?;
        validate_uploaded_subset(&uploaded, file_size)?;
        let completed: HashSet<u32> = uploaded.iter().map(|part| part.part_number).collect();
        let part_size = choose_part_size(file_size);
        let part_count = file_size.div_ceil(part_size);
        let parts = (1..=part_count)
            .filter(|part_number| !completed.contains(&(*part_number as u32)))
            .map(|part_number| UploadPart {
                part_number: part_number as u32,
                upload_url: presign_upload_part(
                    client,
                    key,
                    upload_id,
                    part_number as u32,
                    Utc::now(),
                    MULTIPART_UPLOAD_URL_TTL_SECONDS,
                ),
            })
            .collect();

        Ok(UploadSession {
            mode: "multipart",
            upload_id: Some(upload_id.to_string()),
            key: key.to_string(),
            public_url: format!("{}/{}", client.public_url, key),
            upload_url: None,
            part_size: Some(part_size),
            parts,
            completed_parts: uploaded
                .into_iter()
                .map(|part| CompletedUploadPart {
                    part_number: part.part_number,
                    etag: part.etag,
                })
                .collect(),
        })
    }

    pub async fn complete_upload(
        &self,
        key: &str,
        upload_id: &str,
        parts: &[CompletedUploadPart],
        file_size: u64,
    ) -> Result<String> {
        validate_upload_reference(key, upload_id)?;
        validate_completed_parts(parts, file_size)?;
        let client = self.client()?;
        let uploaded = list_uploaded_parts(client, key, upload_id).await?;
        let mut verified: Vec<CompletedUploadPart> = uploaded
            .into_iter()
            .map(|part| CompletedUploadPart {
                part_number: part.part_number,
                etag: part.etag,
            })
            .collect();
        verified.sort_by_key(|part| part.part_number);
        validate_completed_parts(&verified, file_size)?;
        if verified != parts {
            return Err(AppError::BadRequest(
                "Uploaded R2 parts do not match the completion request".to_string(),
            ));
        }
        complete_multipart(client, key, upload_id, parts).await?;
        Ok(format!("{}/{}", client.public_url, key))
    }

    pub async fn abort_upload(&self, key: &str, upload_id: &str) -> Result<()> {
        validate_upload_reference(key, upload_id)?;
        abort_multipart(self.client()?, key, upload_id).await
    }

    pub async fn delete_object(&self, key: &str) -> Result<()> {
        validate_object_key(key)?;
        let client = self.client()?;
        let path = object_path(client, key);
        let payload_hash = sha256_hex(b"");
        let (authorization, amz_date) = authorization_header(
            client,
            RequestSignature {
                method: "DELETE",
                path: &path,
                query: "",
                canonical_headers: format!(
                    "host:{}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{{amz_date}}\n",
                    client.host
                ),
                signed_headers: "host;x-amz-content-sha256;x-amz-date",
                payload_hash: &payload_hash,
                now: Utc::now(),
            },
        );
        let response = client
            .http
            .delete(format!("{}{}", client.endpoint, path))
            .header("Host", &client.host)
            .header("x-amz-content-sha256", &payload_hash)
            .header("x-amz-date", amz_date)
            .header("Authorization", authorization)
            .send()
            .await
            .map_err(|error| AppError::Internal(format!("R2 delete failed: {error}")))?;
        if response.status().is_success() {
            Ok(())
        } else {
            Err(AppError::Internal(format!(
                "R2 delete failed with {}",
                response.status()
            )))
        }
    }

    pub async fn download_to(&self, key: &str, destination: &Path, limit: u64) -> Result<()> {
        use tokio::io::AsyncWriteExt;
        validate_object_key(key)?;
        let client = self.client()?;
        let path = object_path(client, key);
        let payload_hash = sha256_hex(b"");
        let (authorization, amz_date) = authorization_header(
            client,
            RequestSignature {
                method: "GET",
                path: &path,
                query: "",
                canonical_headers: format!(
                    "host:{}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{{amz_date}}\n",
                    client.host
                ),
                signed_headers: "host;x-amz-content-sha256;x-amz-date",
                payload_hash: &payload_hash,
                now: Utc::now(),
            },
        );
        let mut response = client
            .http
            .get(format!("{}{}", client.endpoint, path))
            .header("Authorization", authorization)
            .header("x-amz-date", amz_date)
            .header("x-amz-content-sha256", payload_hash)
            .send()
            .await
            .map_err(|_| AppError::BadGateway("Could not download EPUB from storage".into()))?
            .error_for_status()
            .map_err(|_| AppError::BadGateway("EPUB is unavailable in storage".into()))?;
        let mut output = tokio::fs::File::create(destination).await?;
        let mut size = 0;
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| AppError::BadGateway("EPUB download interrupted".into()))?
        {
            size += chunk.len() as u64;
            if size > limit {
                return Err(AppError::BadRequest(
                    "EPUB exceeds preparation limit".into(),
                ));
            }
            output.write_all(&chunk).await?;
        }
        output.flush().await?;
        Ok(())
    }

    pub fn validate_video_upload(
        &self,
        file_name: &str,
        content_type: &str,
        file_size: u64,
    ) -> Result<()> {
        validate_video(file_name, content_type, file_size)
    }

    pub fn validate_book_upload(
        &self,
        file_name: &str,
        content_type: &str,
        file_size: u64,
    ) -> Result<()> {
        validate_book_file(file_name, content_type, file_size)
    }

    /// Delete an object only when the URL belongs to the configured R2 public
    /// origin. Historical local or third-party URLs are intentionally ignored.
    pub async fn delete_public_url(&self, url: &str) -> Result<()> {
        let client = self.client()?;
        let prefix = format!("{}/", client.public_url);
        if let Some(key) = url.strip_prefix(&prefix) {
            self.delete_object(key).await?;
        }
        Ok(())
    }

    fn client(&self) -> Result<&R2Client> {
        self.client
            .as_ref()
            .ok_or_else(|| AppError::Internal("R2 uploads are not configured".to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn test_config(endpoint: String) -> S3Config {
        S3Config {
            enabled: true,
            endpoint,
            bucket: "blog-assets".to_string(),
            access_key: "test-access-key".to_string(),
            secret_key: "test-secret-key".to_string(),
            region: "auto".to_string(),
            public_url: "https://assets.example.com".to_string(),
        }
    }

    async fn read_http_request(socket: &mut tokio::net::TcpStream) -> String {
        let mut request = Vec::new();
        let mut buffer = [0_u8; 4096];
        loop {
            let read = socket.read(&mut buffer).await.expect("read request");
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
            if let Some(header_end) = request.windows(4).position(|bytes| bytes == b"\r\n\r\n") {
                let headers = String::from_utf8_lossy(&request[..header_end]);
                let content_length = headers
                    .lines()
                    .find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .and_then(|value| value.trim().parse::<usize>().ok())
                    })
                    .unwrap_or(0);
                if request.len() >= header_end + 4 + content_length {
                    break;
                }
            }
        }
        String::from_utf8(request).expect("HTTP request is UTF-8")
    }

    #[tokio::test]
    async fn begins_multipart_upload_and_presigns_every_part() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind mock R2");
        let address = listener.local_addr().expect("mock R2 address");
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.expect("accept request");
            let mut request = vec![0_u8; 8192];
            let read = socket.read(&mut request).await.expect("read request");
            let request = String::from_utf8_lossy(&request[..read]).to_lowercase();
            assert!(request.starts_with("post /blog-assets/videos/"));
            assert!(request.contains("?uploads http/1.1"));
            assert!(request.contains("content-type: video/mp4"));
            let body = "<InitiateMultipartUploadResult><UploadId>upload-123</UploadId></InitiateMultipartUploadResult>";
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            socket
                .write_all(response.as_bytes())
                .await
                .expect("write response");
        });

        let storage = R2Storage::new(&test_config(format!("http://{address}")));
        let session = storage
            .begin_video_upload("original-4k.mp4", "video/mp4", 130 * 1024 * 1024)
            .await
            .expect("multipart upload starts");

        assert_eq!(session.mode, "multipart");
        assert_eq!(session.upload_id.as_deref(), Some("upload-123"));
        assert_eq!(session.part_size, Some(TARGET_PART_SIZE));
        assert_eq!(session.parts.len(), 3);
        assert!(session.key.starts_with("videos/"));
        assert!(session.public_url.ends_with(".mp4"));
        assert!(session.parts[0].upload_url.contains("partNumber=1"));
        assert!(session.parts[0].upload_url.contains("X-Amz-Signature="));
        server.await.expect("mock server completes");
    }

    #[tokio::test]
    async fn resumes_only_parts_that_r2_has_not_received() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind mock R2");
        let address = listener.local_addr().expect("mock R2 address");
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.expect("accept request");
            let mut request = vec![0_u8; 8192];
            let read = socket.read(&mut request).await.expect("read request");
            let request = String::from_utf8_lossy(&request[..read]);
            assert!(request.starts_with(
                "GET /blog-assets/videos/test.mp4?max-parts=1000&uploadId=upload-123 HTTP/1.1"
            ));
            let body = concat!(
                "<ListPartsResult>",
                "<Part><PartNumber>1</PartNumber><ETag>\"abc123\"</ETag></Part>",
                "<Part><PartNumber>3</PartNumber><ETag>\"def456\"</ETag></Part>",
                "</ListPartsResult>"
            );
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            socket
                .write_all(response.as_bytes())
                .await
                .expect("write response");
        });

        let storage = R2Storage::new(&test_config(format!("http://{address}")));
        let session = storage
            .resume_upload("videos/test.mp4", "upload-123", 130 * 1024 * 1024)
            .await
            .expect("resume multipart upload");

        assert_eq!(session.completed_parts.len(), 2);
        assert_eq!(session.parts.len(), 1);
        assert_eq!(session.parts[0].part_number, 2);
        assert!(session.parts[0].upload_url.contains("X-Amz-Expires=43200"));
        server.await.expect("mock server completes");
    }

    #[tokio::test]
    async fn completes_only_after_r2_parts_match_the_client() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind mock R2");
        let address = listener.local_addr().expect("mock R2 address");
        let server = tokio::spawn(async move {
            let (mut list_socket, _) = listener.accept().await.expect("accept list request");
            let list_request = read_http_request(&mut list_socket).await;
            assert!(list_request.starts_with(
                "GET /blog-assets/videos/test.mp4?max-parts=1000&uploadId=upload-123 HTTP/1.1"
            ));
            let list_body = concat!(
                "<ListPartsResult>",
                "<Part><PartNumber>1</PartNumber><ETag>\"abc123\"</ETag></Part>",
                "</ListPartsResult>"
            );
            let list_response = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                list_body.len(),
                list_body
            );
            list_socket
                .write_all(list_response.as_bytes())
                .await
                .expect("write list response");

            let (mut complete_socket, _) = listener.accept().await.expect("accept completion");
            let complete_request = read_http_request(&mut complete_socket).await;
            assert!(complete_request
                .starts_with("POST /blog-assets/videos/test.mp4?uploadId=upload-123 HTTP/1.1"));
            assert!(complete_request
                .contains("<Part><PartNumber>1</PartNumber><ETag>\"abc123\"</ETag></Part>"));
            complete_socket
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await
                .expect("write completion response");
        });

        let storage = R2Storage::new(&test_config(format!("http://{address}")));
        let result = storage
            .complete_upload(
                "videos/test.mp4",
                "upload-123",
                &[CompletedUploadPart {
                    part_number: 1,
                    etag: "\"abc123\"".to_string(),
                }],
                1,
            )
            .await
            .expect("complete verified multipart upload");

        assert_eq!(result, "https://assets.example.com/videos/test.mp4");
        server.await.expect("mock server completes");
    }

    #[test]
    fn presigned_part_uses_stable_sigv4_parameters() {
        let client = R2Storage::new(&test_config(
            "https://account.r2.cloudflarestorage.com".to_string(),
        ))
        .client
        .expect("R2 client");
        let now = Utc
            .with_ymd_and_hms(2026, 8, 17, 12, 0, 0)
            .single()
            .expect("valid date");
        let url = presign_upload_part(
            &client,
            "videos/test.mp4",
            "upload/id+",
            7,
            now,
            MULTIPART_UPLOAD_URL_TTL_SECONDS,
        );

        assert!(url.contains("X-Amz-Date=20260817T120000Z"));
        assert!(url.contains("X-Amz-Expires=43200"));
        assert!(url.contains("partNumber=7"));
        assert!(url.contains("uploadId=upload%2Fid%2B"));
    }

    #[tokio::test]
    async fn image_upload_is_a_short_lived_direct_put() {
        let storage = R2Storage::new(&test_config(
            "https://account.r2.cloudflarestorage.com".to_string(),
        ));
        let session = storage
            .begin_image_upload("cover.png", "image/png", 1024)
            .await
            .expect("image upload session");
        assert_eq!(session.mode, "single");
        assert!(session.key.starts_with("images/"));
        assert!(session.upload_id.is_none());
        let url = session.upload_url.expect("signed PUT URL");
        assert!(url.contains("X-Amz-Expires=900"));
        assert!(url.contains("X-Amz-SignedHeaders=content-type%3Bhost"));
    }

    #[test]
    fn rejects_unsupported_files_and_unsafe_completion_data() {
        assert!(validate_image("archive.zip", "application/zip", 10).is_err());
        assert!(validate_image("cover.png", "image/png", 10).is_ok());
        assert!(validate_video("archive.zip", "application/zip", 10).is_err());
        assert!(validate_book_file("archive.zip", "application/zip", 10).is_err());
        assert!(validate_book_file("book.pdf", "application/pdf", 10).is_ok());
        assert!(validate_book_file("book.epub", "application/epub+zip", 10).is_ok());
        assert!(validate_upload_reference("../secret", "upload-1").is_err());
        assert!(validate_completed_parts(
            &[
                CompletedUploadPart {
                    part_number: 2,
                    etag: "abc".to_string(),
                },
                CompletedUploadPart {
                    part_number: 1,
                    etag: "def".to_string(),
                },
            ],
            TARGET_PART_SIZE * 2,
        )
        .is_err());
        assert!(validate_completed_parts(
            &[CompletedUploadPart {
                part_number: 1,
                etag: "abc".to_string(),
            }],
            TARGET_PART_SIZE * 2,
        )
        .is_err());
    }
}
