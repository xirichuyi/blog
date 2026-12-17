//! The multipart upload requests this server makes to R2 itself.
use super::signing::{authorization_header, canonical_query, object_path, sha256_hex};
use super::{
    CompletedUploadPart, InitiateMultipartUploadResult, ListPartsResult, ListedPart, R2Client,
    RequestSignature, MAX_PARTS,
};
use crate::utils::error::{AppError, Result};
use chrono::Utc;
use quick_xml::de::from_str;

pub(super) async fn list_uploaded_parts(
    client: &R2Client,
    key: &str,
    upload_id: &str,
) -> Result<Vec<ListedPart>> {
    let path = object_path(client, key);
    let query = canonical_query(vec![
        ("max-parts".to_string(), MAX_PARTS.to_string()),
        ("uploadId".to_string(), upload_id.to_string()),
    ]);
    let payload_hash = sha256_hex(b"");
    let (authorization, amz_date) = authorization_header(
        client,
        RequestSignature {
            method: "GET",
            path: &path,
            query: &query,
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
        .get(format!("{}{}?{}", client.endpoint, path, query))
        .header("Host", &client.host)
        .header("x-amz-content-sha256", &payload_hash)
        .header("x-amz-date", amz_date)
        .header("Authorization", authorization)
        .send()
        .await
        .map_err(|error| AppError::BadGateway(format!("R2 part listing failed: {error}")))?;
    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    if status == reqwest::StatusCode::NOT_FOUND || body.contains("<Code>NoSuchUpload</Code>") {
        return Err(AppError::NotFound(
            "The multipart upload no longer exists".to_string(),
        ));
    }
    if !status.is_success() {
        return Err(AppError::BadGateway(format!(
            "R2 part listing failed with {status}: {body}"
        )));
    }
    from_str::<ListPartsResult>(&body)
        .map(|result| result.parts)
        .map_err(|error| AppError::BadGateway(format!("R2 returned invalid parts XML: {error}")))
}

pub(super) async fn initiate_multipart(
    client: &R2Client,
    key: &str,
    content_type: &str,
) -> Result<String> {
    let path = object_path(client, key);
    let payload_hash = sha256_hex(b"");
    let query = "uploads=";
    let (authorization, amz_date) = authorization_header(client, RequestSignature {
        method: "POST",
        path: &path,
        query,
        canonical_headers: format!(
            "content-type:{content_type}\nhost:{}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{{amz_date}}\n",
            client.host
        ),
        signed_headers: "content-type;host;x-amz-content-sha256;x-amz-date",
        payload_hash: &payload_hash,
        now: Utc::now(),
    });
    let response = client
        .http
        .post(format!("{}{}?uploads", client.endpoint, path))
        .header("Content-Type", content_type)
        .header("Host", &client.host)
        .header("x-amz-content-sha256", &payload_hash)
        .header("x-amz-date", amz_date)
        .header("Authorization", authorization)
        .send()
        .await
        .map_err(|error| AppError::Internal(format!("R2 multipart initiation failed: {error}")))?;
    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(AppError::Internal(format!(
            "R2 multipart initiation failed with {status}: {body}"
        )));
    }
    from_str::<InitiateMultipartUploadResult>(&body)
        .map(|result| result.upload_id)
        .map_err(|error| AppError::Internal(format!("R2 returned invalid upload XML: {error}")))
}

pub(super) async fn complete_multipart(
    client: &R2Client,
    key: &str,
    upload_id: &str,
    parts: &[CompletedUploadPart],
) -> Result<()> {
    let path = object_path(client, key);
    let query = canonical_query(vec![("uploadId".to_string(), upload_id.to_string())]);
    let body = completion_xml(parts);
    let payload_hash = sha256_hex(body.as_bytes());
    let content_type = "application/xml";
    let (authorization, amz_date) = authorization_header(client, RequestSignature {
        method: "POST",
        path: &path,
        query: &query,
        canonical_headers: format!(
            "content-type:{content_type}\nhost:{}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{{amz_date}}\n",
            client.host
        ),
        signed_headers: "content-type;host;x-amz-content-sha256;x-amz-date",
        payload_hash: &payload_hash,
        now: Utc::now(),
    });
    let response = client
        .http
        .post(format!("{}{}?{}", client.endpoint, path, query))
        .header("Content-Type", content_type)
        .header("Host", &client.host)
        .header("x-amz-content-sha256", &payload_hash)
        .header("x-amz-date", amz_date)
        .header("Authorization", authorization)
        .body(body)
        .send()
        .await
        .map_err(|error| AppError::Internal(format!("R2 multipart completion failed: {error}")))?;
    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    if status.is_success() && !body.contains("<Error") {
        Ok(())
    } else {
        Err(AppError::Internal(format!(
            "R2 multipart completion failed with {status}: {body}"
        )))
    }
}

pub(super) async fn abort_multipart(client: &R2Client, key: &str, upload_id: &str) -> Result<()> {
    let path = object_path(client, key);
    let query = canonical_query(vec![("uploadId".to_string(), upload_id.to_string())]);
    let payload_hash = sha256_hex(b"");
    let (authorization, amz_date) = authorization_header(
        client,
        RequestSignature {
            method: "DELETE",
            path: &path,
            query: &query,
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
        .delete(format!("{}{}?{}", client.endpoint, path, query))
        .header("Host", &client.host)
        .header("x-amz-content-sha256", &payload_hash)
        .header("x-amz-date", amz_date)
        .header("Authorization", authorization)
        .send()
        .await
        .map_err(|error| AppError::Internal(format!("R2 multipart abort failed: {error}")))?;
    if response.status().is_success() {
        Ok(())
    } else {
        Err(AppError::Internal(format!(
            "R2 multipart abort failed with {}",
            response.status()
        )))
    }
}

fn completion_xml(parts: &[CompletedUploadPart]) -> String {
    let body = parts
        .iter()
        .map(|part| {
            format!(
                "<Part><PartNumber>{}</PartNumber><ETag>{}</ETag></Part>",
                part.part_number, part.etag
            )
        })
        .collect::<String>();
    format!("<CompleteMultipartUpload>{body}</CompleteMultipartUpload>")
}
