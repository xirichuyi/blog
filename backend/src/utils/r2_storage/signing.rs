//! AWS Signature Version 4 for R2: presigned upload addresses and signed request headers.
use super::{R2Client, RequestSignature, IMAGE_UPLOAD_URL_TTL_SECONDS};
use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

pub(super) fn presign_upload_part(
    client: &R2Client,
    key: &str,
    upload_id: &str,
    part_number: u32,
    now: DateTime<Utc>,
    expires_seconds: u32,
) -> String {
    let date = now.format("%Y%m%d").to_string();
    let amz_date = now.format("%Y%m%dT%H%M%SZ").to_string();
    let scope = credential_scope(client, &date);
    let path = object_path(client, key);
    let query = canonical_query(vec![
        (
            "X-Amz-Algorithm".to_string(),
            "AWS4-HMAC-SHA256".to_string(),
        ),
        (
            "X-Amz-Credential".to_string(),
            format!("{}/{}", client.access_key, scope),
        ),
        ("X-Amz-Date".to_string(), amz_date.clone()),
        ("X-Amz-Expires".to_string(), expires_seconds.to_string()),
        ("X-Amz-SignedHeaders".to_string(), "host".to_string()),
        ("partNumber".to_string(), part_number.to_string()),
        ("uploadId".to_string(), upload_id.to_string()),
    ]);
    let canonical_request = format!(
        "PUT\n{path}\n{query}\nhost:{}\n\nhost\nUNSIGNED-PAYLOAD",
        client.host
    );
    let string_to_sign = string_to_sign(&amz_date, &scope, &canonical_request);
    let signature = signature(client, &date, &string_to_sign);
    format!(
        "{}{}?{}&X-Amz-Signature={signature}",
        client.endpoint, path, query
    )
}

pub(super) fn presign_put_object(
    client: &R2Client,
    key: &str,
    content_type: &str,
    now: DateTime<Utc>,
) -> String {
    let date = now.format("%Y%m%d").to_string();
    let amz_date = now.format("%Y%m%dT%H%M%SZ").to_string();
    let scope = credential_scope(client, &date);
    let path = object_path(client, key);
    let signed_headers = "content-type;host";
    let query = canonical_query(vec![
        (
            "X-Amz-Algorithm".to_string(),
            "AWS4-HMAC-SHA256".to_string(),
        ),
        (
            "X-Amz-Credential".to_string(),
            format!("{}/{}", client.access_key, scope),
        ),
        ("X-Amz-Date".to_string(), amz_date.clone()),
        (
            "X-Amz-Expires".to_string(),
            IMAGE_UPLOAD_URL_TTL_SECONDS.to_string(),
        ),
        (
            "X-Amz-SignedHeaders".to_string(),
            signed_headers.to_string(),
        ),
    ]);
    let canonical_request = format!(
        "PUT\n{path}\n{query}\ncontent-type:{content_type}\nhost:{}\n\n{signed_headers}\nUNSIGNED-PAYLOAD",
        client.host
    );
    let string_to_sign = string_to_sign(&amz_date, &scope, &canonical_request);
    let signature = signature(client, &date, &string_to_sign);
    format!(
        "{}{}?{}&X-Amz-Signature={signature}",
        client.endpoint, path, query
    )
}

pub(super) fn authorization_header(
    client: &R2Client,
    request: RequestSignature<'_>,
) -> (String, String) {
    let date = request.now.format("%Y%m%d").to_string();
    let amz_date = request.now.format("%Y%m%dT%H%M%SZ").to_string();
    let scope = credential_scope(client, &date);
    let canonical_headers = request.canonical_headers.replace("{amz_date}", &amz_date);
    let canonical_request = format!(
        "{}\n{}\n{}\n{canonical_headers}\n{}\n{}",
        request.method, request.path, request.query, request.signed_headers, request.payload_hash
    );
    let string_to_sign = string_to_sign(&amz_date, &scope, &canonical_request);
    let signature = signature(client, &date, &string_to_sign);
    let authorization = format!(
        "AWS4-HMAC-SHA256 Credential={}/{scope},SignedHeaders={},Signature={signature}",
        client.access_key, request.signed_headers
    );
    (authorization, amz_date)
}

pub(super) fn object_path(client: &R2Client, key: &str) -> String {
    format!("/{}/{}", client.bucket, encode_path(key))
}

fn encode_path(key: &str) -> String {
    key.split('/')
        .map(|segment| urlencoding::encode(segment).into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

pub(super) fn canonical_query(parameters: Vec<(String, String)>) -> String {
    let mut encoded = parameters
        .into_iter()
        .map(|(key, value)| {
            format!(
                "{}={}",
                urlencoding::encode(&key),
                urlencoding::encode(&value)
            )
        })
        .collect::<Vec<_>>();
    encoded.sort();
    encoded.join("&")
}

fn credential_scope(client: &R2Client, date: &str) -> String {
    format!("{}/{}/s3/aws4_request", date, client.region)
}

fn string_to_sign(amz_date: &str, scope: &str, canonical_request: &str) -> String {
    format!(
        "AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{}",
        sha256_hex(canonical_request.as_bytes())
    )
}

fn signature(client: &R2Client, date: &str, string_to_sign: &str) -> String {
    let date_key = hmac_sha256(
        format!("AWS4{}", client.secret_key).as_bytes(),
        date.as_bytes(),
    );
    let region_key = hmac_sha256(&date_key, client.region.as_bytes());
    let service_key = hmac_sha256(&region_key, b"s3");
    let signing_key = hmac_sha256(&service_key, b"aws4_request");
    hex::encode(hmac_sha256(&signing_key, string_to_sign.as_bytes()))
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> Vec<u8> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key)
        .unwrap_or_else(|_| unreachable!("HMAC-SHA256 accepts any key length"));
    mac.update(data);
    mac.finalize().into_bytes().to_vec()
}

pub(super) fn sha256_hex(data: &[u8]) -> String {
    hex::encode(Sha256::digest(data))
}
