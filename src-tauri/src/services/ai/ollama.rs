use crate::models::ai::{AIModel, ChatTurn};

fn normalize_base_url(base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return "http://localhost:11434".to_string();
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("http://{}", trimmed)
    }
}

pub async fn list_ollama_models_api(base_url: &str) -> Result<Vec<AIModel>, String> {
    let base = normalize_base_url(base_url);
    let url = format!("{}/api/tags", base);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Network error connecting to Ollama at {}: {}", base, e))?;

    let status = res.status();
    let body = res.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("Ollama returned status {}: {}", status, body));
    }

    let json: serde_json::Value = serde_json::from_str(&body)
        .map_err(|e| format!("Error parsing Ollama models response: {}", e))?;

    let mut results = Vec::new();
    if let Some(models) = json.get("models").and_then(|m| m.as_array()) {
        for m in models {
            if let Some(name) = m.get("name").and_then(|n| n.as_str()) {
                let param_size = m
                    .get("details")
                    .and_then(|d| d.get("parameter_size"))
                    .and_then(|p| p.as_str())
                    .map(|s| format!("Local ({})", s));

                results.push(AIModel {
                    id: name.to_string(),
                    name: name.to_string(),
                    description: param_size,
                });
            }
        }
    }

    results.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(results)
}

pub async fn test_ollama_connection(base_url: &str) -> Result<String, String> {
    let models = list_ollama_models_api(base_url).await?;
    Ok(format!("Ollama connected ({} local models found)", models.len()))
}

pub async fn ask_ollama(
    base_url: &str,
    model: Option<String>,
    prompt: &str,
    history: Option<Vec<ChatTurn>>,
    system_instruction: Option<String>,
    enforcement_level: Option<String>,
) -> Result<String, String> {
    let base = normalize_base_url(base_url);
    let chosen_model = model
        .filter(|m| !m.trim().is_empty())
        .unwrap_or_else(|| "llama3.2".to_string());
    let enf = enforcement_level
        .unwrap_or_else(|| "medium".to_string())
        .to_lowercase();

    let url = format!("{}/api/chat", base);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;

    let mut messages: Vec<serde_json::Value> = Vec::new();
    if let Some(ref sys) = system_instruction {
        if !sys.trim().is_empty() {
            messages.push(serde_json::json!({
                "role": "system",
                "content": sys.trim()
            }));
        }
    }
    if let Some(past_turns) = history {
        for turn in past_turns {
            let role = if turn.role == "user" { "user" } else { "assistant" };
            let clean = turn.text.trim();
            if !clean.is_empty() && !(clean.starts_with('{') && clean.contains("\"candidates\"")) {
                messages.push(serde_json::json!({
                    "role": role,
                    "content": clean
                }));
            }
        }
    }
    messages.push(serde_json::json!({
        "role": "user",
        "content": prompt.trim()
    }));

    let temp = if enf == "high" {
        0.1
    } else if enf == "low" {
        0.4
    } else {
        0.2
    };

    let payload = serde_json::json!({
        "model": chosen_model,
        "messages": messages,
        "stream": false,
        "options": {
            "temperature": temp
        }
    });

    let res = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Network error connecting to Ollama at {}: {}", base, e))?;

    let status = res.status();
    let body = res
        .text()
        .await
        .map_err(|e| format!("Error reading Ollama response: {}", e))?;

    if !status.is_success() {
        return Err(format!("Ollama returned error (Status {}): {}", status, body));
    }

    let json: serde_json::Value = serde_json::from_str(&body)
        .map_err(|e| format!("Error parsing Ollama JSON response: {}", e))?;

    let content = json
        .get("message")
        .and_then(|m| m.get("content"))
        .and_then(|s| s.as_str())
        .unwrap_or_default();

    Ok(content.to_string())
}
