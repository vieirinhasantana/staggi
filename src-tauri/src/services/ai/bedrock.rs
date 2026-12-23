use crate::models::ai::{AIModel, ChatTurn};
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use std::collections::HashMap;

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Clone)]
pub struct BedrockCredentials {
    pub access_key_id: String,
    pub secret_access_key: String,
    pub region: String,
    pub session_token: Option<String>,
}

/// Parses the packed Bedrock credentials string.
/// Formats supported:
/// 1. JSON: `{"accessKeyId": "...", "secretAccessKey": "...", "region": "...", "sessionToken": "..."}`
/// 2. Delimited: `access_key_id###secret_access_key###region(optional, default us-east-1)###session_token(optional)`
pub fn parse_bedrock_credentials(raw: &str) -> Result<BedrockCredentials, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("AWS credentials for Amazon Bedrock were not provided.".to_string());
    }

    if trimmed.starts_with('{') && trimmed.ends_with('}') {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(trimmed) {
            let access_key = v.get("accessKeyId")
                .or_else(|| v.get("access_key_id"))
                .or_else(|| v.get("accessKey"))
                .and_then(|s| s.as_str())
                .unwrap_or("")
                .trim();
            let secret_key = v.get("secretAccessKey")
                .or_else(|| v.get("secret_access_key"))
                .or_else(|| v.get("secretKey"))
                .and_then(|s| s.as_str())
                .unwrap_or("")
                .trim();
            let region = v.get("region")
                .and_then(|s| s.as_str())
                .unwrap_or("us-east-1")
                .trim();
            let session_token = v.get("sessionToken")
                .or_else(|| v.get("session_token"))
                .and_then(|s| s.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());

            if access_key.is_empty() || secret_key.is_empty() {
                return Err("AWS Access Key ID or Secret Access Key is missing.".to_string());
            }

            return Ok(BedrockCredentials {
                access_key_id: access_key.to_string(),
                secret_access_key: secret_key.to_string(),
                region: if region.is_empty() { "us-east-1".to_string() } else { region.to_string() },
                session_token,
            });
        }
    }

    let parts: Vec<&str> = trimmed.split("###").map(|p| p.trim()).collect();
    if parts.len() < 2 {
        return Err("Invalid credentials format. Provide AWS Access Key ID and Secret Access Key.".to_string());
    }

    let access_key = parts[0];
    let secret_key = parts[1];
    let region = if parts.len() > 2 && !parts[2].is_empty() { parts[2] } else { "us-east-1" };
    let session_token = if parts.len() > 3 && !parts[3].is_empty() { Some(parts[3].to_string()) } else { None };

    if access_key.is_empty() || secret_key.is_empty() {
        return Err("AWS Access Key ID and Secret Access Key are required.".to_string());
    }

    Ok(BedrockCredentials {
        access_key_id: access_key.to_string(),
        secret_access_key: secret_key.to_string(),
        region: region.to_string(),
        session_token,
    })
}

fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> Vec<u8> {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC can take key of any size");
    mac.update(data);
    mac.finalize().into_bytes().to_vec()
}

fn get_signature_key(key: &str, date_stamp: &str, region_name: &str, service_name: &str) -> Vec<u8> {
    let k_secret = format!("AWS4{}", key);
    let k_date = hmac_sha256(k_secret.as_bytes(), date_stamp.as_bytes());
    let k_region = hmac_sha256(&k_date, region_name.as_bytes());
    let k_service = hmac_sha256(&k_region, service_name.as_bytes());
    hmac_sha256(&k_service, b"aws4_request")
}

/// Percent-encodes a single URI path segment per RFC 3986 (unreserved: A-Z, a-z, 0-9, '-', '.', '_', '~').
/// Ensures characters like ':' in Bedrock model IDs (e.g. `...v2:0`) are encoded once as `%3A`.
fn encode_uri_segment(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

/// Formats verbose AWS Bedrock HTTP errors into concise, actionable messages (never dumping multi-KB SigV4 canonical blocks).
fn format_concise_bedrock_error(status: u16, region: &str, raw_body: &str) -> String {
    let extracted = if let Ok(v) = serde_json::from_str::<serde_json::Value>(raw_body) {
        v.get("message")
            .or_else(|| v.get("Message"))
            .or_else(|| v.get("error"))
            .and_then(|m| m.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| raw_body.to_string())
    } else {
        raw_body.to_string()
    };

    // Strip giant SigV4 "The Canonical String for this request should have been..." dumps
    let clean = extracted
        .split("The Canonical String")
        .next()
        .unwrap_or(&extracted)
        .split("The String-to-Sign")
        .next()
        .unwrap_or(&extracted)
        .replace('\n', " ")
        .trim()
        .to_string();

    let truncated = if clean.chars().count() > 220 {
        let short: String = clean.chars().take(220).collect();
        format!("{}...", short.trim_end())
    } else {
        clean
    };

    if truncated.is_empty() {
        format!("AWS Bedrock ({}) returned HTTP {}.", region, status)
    } else {
        format!("AWS Bedrock ({}, HTTP {}): {}", region, status, truncated)
    }
}

/// Signs an HTTP request using AWS Signature Version 4 (SigV4).
/// Properly separates URI path and sorted canonical query string.
fn sign_request(
    method: &str,
    uri: &str,
    service: &str,
    creds: &BedrockCredentials,
    payload: &[u8],
    amz_date: &str,
    date_stamp: &str,
    host: &str,
) -> HashMap<String, String> {
    let payload_hash = sha256_hex(payload);

    let (raw_path, raw_query) = match uri.split_once('?') {
        Some((p, q)) => (if p.is_empty() { "/" } else { p }, q),
        None => (if uri.is_empty() { "/" } else { uri }, ""),
    };

    let canonical_query = if raw_query.is_empty() {
        String::new()
    } else {
        let mut pairs: Vec<(&str, &str)> = raw_query
            .split('&')
            .filter(|s| !s.is_empty())
            .map(|pair| pair.split_once('=').unwrap_or((pair, "")))
            .collect();
        pairs.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
        pairs
            .into_iter()
            .map(|(k, v)| format!("{}={}", encode_uri_segment(k), encode_uri_segment(v)))
            .collect::<Vec<_>>()
            .join("&")
    };

    let mut headers_to_sign = vec![
        ("content-type".to_string(), "application/json".to_string()),
        ("host".to_string(), host.to_string()),
        ("x-amz-date".to_string(), amz_date.to_string()),
    ];

    if let Some(ref token) = creds.session_token {
        headers_to_sign.push(("x-amz-security-token".to_string(), token.clone()));
    }

    headers_to_sign.sort_by(|a, b| a.0.cmp(&b.0));

    let canonical_headers = headers_to_sign
        .iter()
        .map(|(k, v)| format!("{}:{}\n", k, v.trim()))
        .collect::<Vec<_>>()
        .join("");

    let signed_headers = headers_to_sign
        .iter()
        .map(|(k, _)| k.as_str())
        .collect::<Vec<_>>()
        .join(";");

    let canonical_request = format!(
        "{}\n{}\n{}\n{}\n{}\n{}",
        method, raw_path, canonical_query, canonical_headers, signed_headers, payload_hash
    );

    let credential_scope = format!("{}/{}/{}/aws4_request", date_stamp, creds.region, service);
    let string_to_sign = format!(
        "AWS4-HMAC-SHA256\n{}\n{}\n{}",
        amz_date,
        credential_scope,
        sha256_hex(canonical_request.as_bytes())
    );

    let signing_key = get_signature_key(&creds.secret_access_key, date_stamp, &creds.region, service);
    let signature = hex::encode(hmac_sha256(&signing_key, string_to_sign.as_bytes()));

    let authorization_header = format!(
        "AWS4-HMAC-SHA256 Credential={}/{}, SignedHeaders={}, Signature={}",
        creds.access_key_id, credential_scope, signed_headers, signature
    );

    let mut out = HashMap::new();
    out.insert("Authorization".to_string(), authorization_header);
    out.insert("x-amz-date".to_string(), amz_date.to_string());
    out.insert("content-type".to_string(), "application/json".to_string());
    if let Some(ref token) = creds.session_token {
        out.insert("x-amz-security-token".to_string(), token.clone());
    }
    out
}

fn get_current_amz_dates() -> (String, String) {
    let now = std::time::SystemTime::now();
    let dur = now.duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    let secs = dur.as_secs() as i64;

    // Civil date calculation
    let days = secs / 86400;
    let time_of_day = secs % 86400;
    let hours = time_of_day / 3600;
    let mins = (time_of_day % 3600) / 60;
    let sec = time_of_day % 60;

    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u32;
    let yoe = (doe - doe / 1024 + doe / 1461 - doe / 14244) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };

    let date_stamp = format!("{:04}{:02}{:02}", y, m, d);
    let amz_date = format!("{:04}{:02}{:02}T{:02}{:02}{:02}Z", y, m, d, hours, mins, sec);
    (amz_date, date_stamp)
}

/// Determines the appropriate runtime region for Bedrock invocation based on the model ID and configured region.
/// Cross-region profiles (us.*, eu.*, apc.*) and models like Nova must be invoked against endpoints
/// in their supported geographic footprint.
pub fn determine_runtime_region(model_id: &str, configured_region: &str) -> String {
    let m = model_id.trim();
    if m.starts_with("us.") {
        if configured_region == "us-west-2" || configured_region == "us-east-2" {
            configured_region.to_string()
        } else {
            "us-east-1".to_string()
        }
    } else if m.starts_with("eu.") {
        if configured_region == "eu-central-1" {
            configured_region.to_string()
        } else {
            "eu-west-1".to_string()
        }
    } else if m.starts_with("apc.") {
        if configured_region == "ap-northeast-1" {
            configured_region.to_string()
        } else {
            "ap-southeast-1".to_string()
        }
    } else if m.starts_with("amazon.nova") {
        if configured_region.starts_with("us-") {
            configured_region.to_string()
        } else {
            "us-east-1".to_string()
        }
    } else if m.contains("claude") || m.contains("llama") || m.contains("mistral") {
        if configured_region.starts_with("eu-") {
            "eu-west-1".to_string()
        } else if configured_region.starts_with("ap-") {
            "ap-southeast-1".to_string()
        } else {
            "us-east-1".to_string()
        }
    } else {
        configured_region.to_string()
    }
}

/// Resolves a requested model ID to the mandatory AWS Bedrock Cross-Region Inference Profile
/// when required by AWS Bedrock for on-demand invocations (e.g. `us.anthropic.claude-3-5-sonnet-20241022-v2:0`).
pub fn resolve_inference_profile_id(model_id: &str, region: &str) -> String {
    let trimmed = model_id.trim();

    // If it's already an inference profile ID (starts with us., eu., apc., global. or an arn:)
    if trimmed.starts_with("us.")
        || trimmed.starts_with("eu.")
        || trimmed.starts_with("apc.")
        || trimmed.starts_with("global.")
        || trimmed.starts_with("arn:aws:bedrock:")
    {
        return trimmed.to_string();
    }

    // Determine geographic prefix based on the AWS region
    let prefix = if region.starts_with("eu-") {
        "eu."
    } else if region.starts_with("ap-") {
        "apc."
    } else {
        // Default to US cross-region profile (works for us-east-1, us-west-2, sa-east-1, etc.)
        "us."
    };

    // Models on Bedrock that require a Cross-Region Inference Profile for on-demand invocation
    // (Skip provisioned-only context window suffixes like `:18k`, `:200k`, `:8k` which have multiple colons)
    let colon_count = trimmed.chars().filter(|&c| c == ':').count();
    if colon_count <= 1
        && (trimmed.contains("claude-3")
            || trimmed.contains("claude-4")
            || trimmed.contains("claude-sonnet")
            || trimmed.contains("claude-haiku")
            || trimmed.contains("claude-opus")
            || trimmed.contains("llama3-1")
            || trimmed.contains("llama3-2")
            || trimmed.contains("llama3-3")
            || trimmed.contains("llama4")
            || trimmed.contains("nova-"))
    {
        return format!("{}{}", prefix, trimmed);
    }

    trimmed.to_string()
}

pub fn get_default_bedrock_models() -> Vec<AIModel> {
    vec![
        AIModel {
            id: "us.anthropic.claude-3-5-sonnet-20241022-v2:0".to_string(),
            name: "Claude 3.5 Sonnet v2 (Inference Profile)".to_string(),
            description: Some("Anthropic Claude 3.5 Sonnet v2 via Bedrock US Profile".to_string()),
        },
        AIModel {
            id: "us.anthropic.claude-3-5-haiku-20241022-v1:0".to_string(),
            name: "Claude 3.5 Haiku (Inference Profile)".to_string(),
            description: Some("High-speed, cost-effective reasoning via US Profile".to_string()),
        },
        AIModel {
            id: "us.anthropic.claude-3-7-sonnet-20250219-v1:0".to_string(),
            name: "Claude 3.7 Sonnet (Inference Profile)".to_string(),
            description: Some("Anthropic Claude 3.7 Hybrid Reasoning via US Profile".to_string()),
        },
        AIModel {
            id: "us.meta.llama3-3-70b-instruct-v1:0".to_string(),
            name: "Llama 3.3 70B (Inference Profile)".to_string(),
            description: Some("Meta Llama 3.3 70B via Bedrock US Profile".to_string()),
        },
        AIModel {
            id: "us.amazon.nova-pro-v1:0".to_string(),
            name: "Amazon Nova Pro (Inference Profile)".to_string(),
            description: Some("High-capability multimodal model by AWS".to_string()),
        },
        AIModel {
            id: "us.amazon.nova-lite-v1:0".to_string(),
            name: "Amazon Nova Lite (Inference Profile)".to_string(),
            description: Some("Fast, ultra-affordable multimodal model by AWS".to_string()),
        },
    ]
}

pub async fn list_bedrock_models_api(credentials_raw: &str) -> Result<Vec<AIModel>, String> {
    let creds = parse_bedrock_credentials(credentials_raw)?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let host = format!("bedrock.{}.amazonaws.com", creds.region);
    let (amz_date, date_stamp) = get_current_amz_dates();

    let mut discovered_models = Vec::new();

    // 1. First, query Cross-Region Inference Profiles (/inference-profiles)
    let inf_uri = "/inference-profiles?typeEquals=SYSTEM_DEFINED";
    let inf_url = format!("https://{}{}", host, inf_uri);
    let inf_headers = sign_request("GET", inf_uri, "bedrock", &creds, b"", &amz_date, &date_stamp, &host);

    let mut req_inf = client.get(&inf_url);
    for (k, v) in inf_headers {
        req_inf = req_inf.header(k, v);
    }

    if let Ok(res_inf) = req_inf.send().await {
        if res_inf.status().is_success() {
            if let Ok(json) = res_inf.json::<serde_json::Value>().await {
                if let Some(arr) = json.get("inferenceProfileSummaries").and_then(|m| m.as_array()) {
                    for p in arr {
                        let id = p.get("inferenceProfileId").and_then(|s| s.as_str()).unwrap_or("");
                        let name = p.get("inferenceProfileName").and_then(|s| s.as_str()).unwrap_or(id);
                        let status = p.get("status").and_then(|s| s.as_str()).unwrap_or("ACTIVE");

                        if status == "ACTIVE" && !id.is_empty() {
                            let is_relevant = id.contains("claude")
                                || id.contains("llama")
                                || id.contains("nova")
                                || id.contains("mistral")
                                || id.contains("deepseek");
                            if is_relevant {
                                discovered_models.push(AIModel {
                                    id: id.to_string(),
                                    name: format!("{} [Inference Profile]", name),
                                    description: Some(format!("Bedrock Cross-Region Profile • {}", id)),
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Query Foundation Models (/foundation-models) — keep only ACTIVE + ON_DEMAND/INFERENCE_PROFILE text models
    let fm_uri = "/foundation-models";
    let fm_url = format!("https://{}{}", host, fm_uri);
    let fm_headers = sign_request("GET", fm_uri, "bedrock", &creds, b"", &amz_date, &date_stamp, &host);

    let mut req_fm = client.get(&fm_url);
    for (k, v) in fm_headers {
        req_fm = req_fm.header(k, v);
    }

    if let Ok(res_fm) = req_fm.send().await {
        if res_fm.status().is_success() {
            if let Ok(json) = res_fm.json::<serde_json::Value>().await {
                if let Some(arr) = json.get("modelSummaries").and_then(|m| m.as_array()) {
                    for m in arr {
                        let raw_id = m.get("modelId").and_then(|s| s.as_str()).unwrap_or("");
                        let name = m.get("modelName").and_then(|s| s.as_str()).unwrap_or(raw_id);
                        let provider = m.get("providerName").and_then(|s| s.as_str()).unwrap_or("AWS Bedrock");

                        // Skip legacy / deprecated models
                        let lifecycle_status = m
                            .pointer("/modelLifecycle/status")
                            .and_then(|s| s.as_str())
                            .unwrap_or("ACTIVE");
                        if lifecycle_status != "ACTIVE" {
                            continue;
                        }

                        // Skip provisioned-only context-window variants (e.g. `:18k`, `:200k`, `:8k`)
                        let inference_types = m.get("inferenceTypesSupported").and_then(|i| i.as_array());
                        let supports_serverless = inference_types.map_or(true, |types| {
                            types.iter().any(|t| {
                                matches!(t.as_str(), Some("ON_DEMAND") | Some("INFERENCE_PROFILE"))
                            })
                        });
                        if !supports_serverless {
                            continue;
                        }

                        let modalities = m.get("outputModalities").and_then(|o| o.as_array());
                        let is_text = modalities.map_or(true, |mods| {
                            mods.iter().any(|v| v.as_str() == Some("TEXT"))
                        });
                        // Exclude pure embedding/rerank models that inadvertently omit outputModalities
                        let is_embedding = raw_id.contains("embed") || raw_id.contains("rerank");

                        if is_text && !is_embedding && !raw_id.is_empty() {
                            let resolved_id = resolve_inference_profile_id(raw_id, &creds.region);
                            let already_in = discovered_models.iter().any(|existing| existing.id == resolved_id);
                            if !already_in {
                                discovered_models.push(AIModel {
                                    id: resolved_id,
                                    name: format!("{} ({})", name, provider),
                                    description: Some(format!("Amazon Bedrock • {}", provider)),
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    if !discovered_models.is_empty() {
        return Ok(discovered_models);
    }

    Ok(get_default_bedrock_models())
}

pub async fn test_bedrock_connection(credentials_raw: &str, model: Option<String>) -> Result<String, String> {
    let creds = parse_bedrock_credentials(credentials_raw)?;

    // 1. Primary check: if a target model is selected, validate live runtime invocation directly.
    // This works even when corporate IAM policies only grant `bedrock:InvokeModel` (runtime plane)
    // without granting `bedrock:ListFoundationModels` (control plane).
    if let Some(target_model) = model.filter(|m| !m.trim().is_empty()) {
        match ask_bedrock(credentials_raw, Some(target_model.clone()), "Hi", None, None, None).await {
            Ok(_) => {
                return Ok(format!(
                    "AWS Bedrock connection & model '{}' verified!",
                    target_model
                ));
            }
            Err(runtime_err) => {
                // If runtime invocation of the specific model failed (e.g. model not enabled or cross-region profile mismatch),
                // verify whether AWS SigV4 credentials themselves are valid via list_bedrock_models_api.
                if let Ok(models) = list_bedrock_models_api(credentials_raw).await {
                    if !models.is_empty() {
                        return Ok(format!(
                            "AWS Bedrock SigV4 connection ({}) verified! ({} models available; note on '{}': {})",
                            creds.region,
                            models.len(),
                            target_model,
                            runtime_err
                        ));
                    }
                }
                return Err(runtime_err);
            }
        }
    }

    // 2. Fallback check when no model is specified: query control plane (/foundation-models)
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let host = format!("bedrock.{}.amazonaws.com", creds.region);
    let uri = "/foundation-models";
    let url = format!("https://{}{}", host, uri);

    let (amz_date, date_stamp) = get_current_amz_dates();
    let headers = sign_request("GET", uri, "bedrock", &creds, b"", &amz_date, &date_stamp, &host);

    let mut req = client.get(&url);
    for (k, v) in headers {
        req = req.header(k, v);
    }

    let res = req
        .send()
        .await
        .map_err(|e| format!("Failed to reach AWS Bedrock endpoint ({}): {}", creds.region, e))?;
    let status = res.status();
    if !status.is_success() {
        let err_body = res.text().await.unwrap_or_default();
        return Err(format_concise_bedrock_error(status.as_u16(), &creds.region, &err_body));
    }

    Ok(format!(
        "AWS Bedrock connection ({}) verified!",
        creds.region
    ))
}

pub async fn ask_bedrock(
    credentials_raw: &str,
    model: Option<String>,
    prompt: &str,
    history: Option<Vec<ChatTurn>>,
    system_instruction: Option<String>,
    _enforcement_level: Option<String>,
) -> Result<String, String> {
    let creds = parse_bedrock_credentials(credentials_raw)?;
    let raw_model_id = model.unwrap_or_else(|| "us.anthropic.claude-3-5-sonnet-20241022-v2:0".to_string());
    let model_id = resolve_inference_profile_id(&raw_model_id, &creds.region);
    let runtime_region = determine_runtime_region(&model_id, &creds.region);

    let mut runtime_creds = creds.clone();
    runtime_creds.region = runtime_region.clone();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(90))
        .build()
        .map_err(|e| e.to_string())?;

    let host = format!("bedrock-runtime.{}.amazonaws.com", runtime_region);

    let has_history = history.is_some();

    // Build clean alternating messages (role must be strictly "user" | "assistant")
    let mut messages: Vec<serde_json::Value> = Vec::new();
    if let Some(hist) = history {
        for turn in hist {
            let role = if turn.role == "user" { "user" } else { "assistant" };
            let text = turn.text.trim();
            if text.is_empty() || (text.starts_with('{') && text.contains("\"candidates\"")) {
                continue;
            }
            if let Some(last) = messages.last_mut() {
                if last.get("role").and_then(|r| r.as_str()) == Some(role) {
                    if let Some(content_arr) = last.get_mut("content").and_then(|c| c.as_array_mut()) {
                        if let Some(first_block) = content_arr.first_mut() {
                            if let Some(existing_text) = first_block.get_mut("text").and_then(|t| t.as_str()) {
                                let merged = format!("{}\n\n{}", existing_text, text);
                                *first_block = serde_json::json!({ "text": merged });
                                continue;
                            }
                        }
                    }
                }
            }
            messages.push(serde_json::json!({
                "role": role,
                "content": [{ "text": text }]
            }));
        }
    }

    // Merge or append the user prompt
    let clean_prompt = prompt.trim();
    if let Some(last) = messages.last_mut() {
        if last.get("role").and_then(|r| r.as_str()) == Some("user") {
            if let Some(content_arr) = last.get_mut("content").and_then(|c| c.as_array_mut()) {
                if let Some(first_block) = content_arr.first_mut() {
                    if let Some(existing_text) = first_block.get_mut("text").and_then(|t| t.as_str()) {
                        let merged = format!("{}\n\n{}", existing_text, clean_prompt);
                        *first_block = serde_json::json!({ "text": merged });
                    }
                }
            }
        } else {
            messages.push(serde_json::json!({
                "role": "user",
                "content": [{ "text": clean_prompt }]
            }));
        }
    } else {
        messages.push(serde_json::json!({
            "role": "user",
            "content": [{ "text": clean_prompt }]
        }));
    }

    // Ensure conversation starts with user message
    if let Some(first) = messages.first() {
        if first.get("role").and_then(|r| r.as_str()) != Some("user") {
            messages.insert(0, serde_json::json!({
                "role": "user",
                "content": [{ "text": "Hello" }]
            }));
        }
    }

    let max_tokens = if clean_prompt == "Hi" && !has_history && system_instruction.is_none() {
        64
    } else {
        4096
    };

    // 1. Primary Strategy: AWS Bedrock Converse API (POST /model/{encoded_model_id}/converse)
    let mut converse_payload = serde_json::json!({
        "messages": messages,
        "inferenceConfig": {
            "maxTokens": max_tokens,
            "temperature": 0.5
        }
    });
    if let Some(sys) = system_instruction.as_deref() {
        if !sys.trim().is_empty() {
            converse_payload["system"] = serde_json::json!([{ "text": sys.trim() }]);
        }
    }

    let encoded_model_id = encode_uri_segment(&model_id);
    let converse_uri = format!("/model/{}/converse", encoded_model_id);
    let converse_bytes = serde_json::to_vec(&converse_payload).map_err(|e| e.to_string())?;

    let (status, raw_text) = post_bedrock_signed(
        &client,
        &host,
        &converse_uri,
        &runtime_creds,
        &converse_bytes,
    )
    .await
    .map_err(|e| format!("Failed to connect to AWS Bedrock Runtime ({}): {}", runtime_region, e))?;

    if status.is_success() {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_text) {
            if let Some(content_arr) = val.pointer("/output/message/content").and_then(|c| c.as_array()) {
                let texts: Vec<String> = content_arr
                    .iter()
                    .filter_map(|item| {
                        item.get("text")
                            .and_then(|t| t.as_str())
                            .or_else(|| item.pointer("/reasoningContent/reasoningText/text").and_then(|t| t.as_str()))
                            .map(String::from)
                    })
                    .collect();
                if !texts.is_empty() {
                    return Ok(texts.join("\n"));
                }
            }
        }
        return Ok("OK".to_string());
    }

    // 2. Secondary Fallback: Direct InvokeModel API (/model/{encoded_model_id}/invoke)
    if status.as_u16() == 404 || status.as_u16() == 400 {
        if let Ok(fallback_text) = invoke_bedrock_model_fallback(
            &client,
            &host,
            &runtime_creds,
            &model_id,
            clean_prompt,
            &messages,
            system_instruction.as_deref(),
        ).await {
            return Ok(fallback_text);
        }
    }

    Err(format_concise_bedrock_error(
        status.as_u16(),
        &runtime_region,
        &raw_text,
    ))
}

/// Sends a SigV4-signed POST request to Bedrock Runtime, using single-encoded RFC-3986 path segments (`%3A`)
/// as primary canonical URI and automatically falling back to double-encoded (`%253A`) if an endpoint requires it.
async fn post_bedrock_signed(
    client: &reqwest::Client,
    host: &str,
    wire_uri: &str,
    creds: &BedrockCredentials,
    body_bytes: &[u8],
) -> Result<(reqwest::StatusCode, String), reqwest::Error> {
    let url = format!("https://{}{}", host, wire_uri);
    let (amz_date, date_stamp) = get_current_amz_dates();
    let headers = sign_request(
        "POST",
        wire_uri,
        "bedrock",
        creds,
        body_bytes,
        &amz_date,
        &date_stamp,
        host,
    );

    let mut req = client.post(&url);
    for (k, v) in headers {
        req = req.header(k, v);
    }
    req = req.body(body_bytes.to_vec());

    let res = req.send().await?;
    let status = res.status();
    let raw_text = res.text().await.unwrap_or_default();

    let double_encoded_canonical_uri = wire_uri.replace('%', "%25");
    if status.as_u16() == 403
        && wire_uri != double_encoded_canonical_uri
        && (raw_text.contains("The Canonical String") || raw_text.contains("signature we calculated"))
    {
        let (amz_date2, date_stamp2) = get_current_amz_dates();
        let headers2 = sign_request(
            "POST",
            &double_encoded_canonical_uri,
            "bedrock",
            creds,
            body_bytes,
            &amz_date2,
            &date_stamp2,
            host,
        );
        let mut req2 = client.post(&url);
        for (k, v) in headers2 {
            req2 = req2.header(k, v);
        }
        req2 = req2.body(body_bytes.to_vec());
        let res2 = req2.send().await?;
        let status2 = res2.status();
        let raw_text2 = res2.text().await.unwrap_or_default();
        return Ok((status2, raw_text2));
    }

    Ok((status, raw_text))
}

async fn invoke_bedrock_model_fallback(
    client: &reqwest::Client,
    host: &str,
    creds: &BedrockCredentials,
    model_id: &str,
    prompt: &str,
    messages: &[serde_json::Value],
    system_instruction: Option<&str>,
) -> Result<String, String> {
    let encoded_model_id = encode_uri_segment(model_id);
    let uri = format!("/model/{}/invoke", encoded_model_id);

    let body_bytes: Vec<u8> = if model_id.contains("anthropic") {
        let mut anthropic_msgs = Vec::new();
        for m in messages {
            let role = m.get("role").and_then(|r| r.as_str()).unwrap_or("user");
            let text = m.pointer("/content/0/text").and_then(|t| t.as_str()).unwrap_or("");
            anthropic_msgs.push(serde_json::json!({
                "role": role,
                "content": text
            }));
        }

        let mut payload = serde_json::json!({
            "anthropic_version": "bedrock-2023-05-31",
            "max_tokens": 4096,
            "messages": anthropic_msgs
        });
        if let Some(sys) = system_instruction {
            if !sys.trim().is_empty() {
                payload["system"] = serde_json::Value::String(sys.to_string());
            }
        }
        serde_json::to_vec(&payload).map_err(|e| e.to_string())?
    } else if model_id.contains("amazon.nova") {
        let mut nova_msgs = Vec::new();
        for m in messages {
            let role = m.get("role").and_then(|r| r.as_str()).unwrap_or("user");
            let text = m.pointer("/content/0/text").and_then(|t| t.as_str()).unwrap_or("");
            nova_msgs.push(serde_json::json!({
                "role": role,
                "content": [{"text": text}]
            }));
        }
        let mut payload = serde_json::json!({
            "messages": nova_msgs,
            "inferenceConfig": {
                "max_new_tokens": 4096
            }
        });
        if let Some(sys) = system_instruction {
            if !sys.trim().is_empty() {
                payload["system"] = serde_json::json!([{"text": sys}]);
            }
        }
        serde_json::to_vec(&payload).map_err(|e| e.to_string())?
    } else {
        // Llama / Generic format
        let formatted = if let Some(sys) = system_instruction {
            format!("<system>\n{}\n</system>\n\nUser: {}\nAssistant:", sys, prompt)
        } else {
            format!("User: {}\nAssistant:", prompt)
        };
        let payload = serde_json::json!({
            "prompt": formatted,
            "max_gen_len": 2048,
            "temperature": 0.5
        });
        serde_json::to_vec(&payload).map_err(|e| e.to_string())?
    };

    let (status, raw_text) = post_bedrock_signed(client, host, &uri, creds, &body_bytes)
        .await
        .map_err(|e| e.to_string())?;

    if !status.is_success() {
        return Err(format_concise_bedrock_error(status.as_u16(), &creds.region, &raw_text));
    }

    let val: serde_json::Value = serde_json::from_str(&raw_text).map_err(|e| e.to_string())?;

    if let Some(content_arr) = val.get("content").and_then(|c| c.as_array()) {
        let texts: Vec<String> = content_arr
            .iter()
            .filter_map(|item| item.get("text").and_then(|t| t.as_str()).map(String::from))
            .collect();
        if !texts.is_empty() {
            return Ok(texts.join("\n"));
        }
    }
    if let Some(nova_text) = val.pointer("/output/message/content/0/text").and_then(|s| s.as_str()) {
        return Ok(nova_text.to_string());
    }
    if let Some(gen_text) = val.get("generation").and_then(|g| g.as_str()) {
        return Ok(gen_text.to_string());
    }

    Ok(raw_text)
}
