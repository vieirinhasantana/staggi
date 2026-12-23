use aes_gcm::aead::{Aead, KeyInit, OsRng};
use aes_gcm::{AeadCore, Aes256Gcm, Nonce};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use tauri::Manager;

static VAULT_CACHE: OnceLock<Mutex<Option<HashMap<String, String>>>> = OnceLock::new();

fn vault_mutex() -> &'static Mutex<Option<HashMap<String, String>>> {
    VAULT_CACHE.get_or_init(|| Mutex::new(None))
}

fn vault_path(app: &tauri::AppHandle) -> PathBuf {
    let base = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("app.staggi"));
    let _ = std::fs::create_dir_all(&base);
    base.join("vault.enc")
}

fn derive_vault_key(app: &tauri::AppHandle) -> [u8; 32] {
    let user = std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .unwrap_or_else(|_| "staggi-user".to_string());
    let data_dir = vault_path(app).to_string_lossy().to_string();
    let mut hasher = Sha256::new();
    hasher.update(b"staggi-local-vault-v1:");
    hasher.update(user.as_bytes());
    hasher.update(b":");
    hasher.update(data_dir.as_bytes());
    hasher.finalize().into()
}

fn load_vault_map(app: &tauri::AppHandle) -> HashMap<String, String> {
    let path = vault_path(app);
    let Ok(bytes) = std::fs::read(&path) else {
        return HashMap::new();
    };
    if bytes.len() <= 12 {
        return HashMap::new();
    }
    let (nonce_bytes, ciphertext) = bytes.split_at(12);
    let key = derive_vault_key(app);
    let cipher = Aes256Gcm::new_from_slice(&key).ok();
    let Some(cipher) = cipher else {
        return HashMap::new();
    };
    let nonce = Nonce::from_slice(nonce_bytes);
    let Ok(plaintext) = cipher.decrypt(nonce, ciphertext) else {
        return HashMap::new();
    };
    serde_json::from_slice(&plaintext).unwrap_or_default()
}

fn persist_vault_map(app: &tauri::AppHandle, map: &HashMap<String, String>) -> Result<(), String> {
    let path = vault_path(app);
    let plaintext = serde_json::to_vec(map).map_err(|e| format!("Vault serialize error: {}", e))?;
    let key = derive_vault_key(app);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|e| format!("Vault cipher error: {}", e))?;
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let ciphertext = cipher
        .encrypt(&nonce, plaintext.as_ref())
        .map_err(|e| format!("Vault encrypt error: {}", e))?;

    let mut out = Vec::with_capacity(12 + ciphertext.len());
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&ciphertext);
    std::fs::write(&path, out).map_err(|e| format!("Failed to write vault: {}", e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[tauri::command]
pub fn store_secret(app: tauri::AppHandle, key: String, value: String) -> Result<(), String> {
    let clean_key = key.trim().to_string();
    if clean_key.is_empty() {
        return Err("Secret key cannot be empty".to_string());
    }
    let mut guard = vault_mutex().lock().map_err(|e| e.to_string())?;
    let map = guard.get_or_insert_with(|| load_vault_map(&app));
    if value.is_empty() {
        map.remove(&clean_key);
    } else {
        map.insert(clean_key, value);
    }
    persist_vault_map(&app, map)
}

#[tauri::command]
pub fn get_secret(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return Ok(None);
    }
    let mut guard = vault_mutex().lock().map_err(|e| e.to_string())?;
    let map = guard.get_or_insert_with(|| load_vault_map(&app));
    Ok(map.get(clean_key).cloned())
}

#[tauri::command]
pub fn delete_secret(app: tauri::AppHandle, key: String) -> Result<(), String> {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return Ok(());
    }
    let mut guard = vault_mutex().lock().map_err(|e| e.to_string())?;
    let map = guard.get_or_insert_with(|| load_vault_map(&app));
    if map.remove(clean_key).is_some() {
        persist_vault_map(&app, map)?;
    }
    Ok(())
}

#[tauri::command]
pub fn store_secrets_batch(
    app: tauri::AppHandle,
    entries: HashMap<String, String>,
) -> Result<(), String> {
    let mut guard = vault_mutex().lock().map_err(|e| e.to_string())?;
    let map = guard.get_or_insert_with(|| load_vault_map(&app));
    for (k, v) in entries {
        let clean_key = k.trim().to_string();
        if clean_key.is_empty() {
            continue;
        }
        if v.is_empty() {
            map.remove(&clean_key);
        } else {
            map.insert(clean_key, v);
        }
    }
    persist_vault_map(&app, map)
}

#[tauri::command]
pub fn get_secrets_batch(
    app: tauri::AppHandle,
    keys: Vec<String>,
) -> Result<HashMap<String, String>, String> {
    let mut guard = vault_mutex().lock().map_err(|e| e.to_string())?;
    let map = guard.get_or_insert_with(|| load_vault_map(&app));
    let mut out = HashMap::new();
    for k in keys {
        if let Some(val) = map.get(k.trim()) {
            if !val.is_empty() {
                out.insert(k, val.clone());
            }
        }
    }
    Ok(out)
}
