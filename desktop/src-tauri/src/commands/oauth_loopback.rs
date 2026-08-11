//! One-shot OAuth loopback receiver for desktop SSO POCs.
//!
//! Listens on `127.0.0.1:<port>` for a single browser redirect of the form
//! `GET /callback?code=…&state=…`, responds with a tiny HTML page, and
//! returns the authorization code to the frontend.
//!
//! Used with local [vercel-labs/emulate](https://github.com/vercel-labs/emulate)
//! Google OIDC (`buzz-sso` package) — not a production OAuth server.

use std::time::Duration;

use tauri::command;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::time::timeout;

const DEFAULT_TIMEOUT_SECS: u64 = 180;

/// Wait for an OAuth redirect on a local loopback port.
///
/// # Arguments
/// * `port` — TCP port (e.g. 8765). Binds `127.0.0.1` only.
/// * `expected_state` — if non-empty, require matching `state` query param.
/// * `timeout_secs` — overall wait timeout (default 180s).
#[command]
pub async fn oauth_loopback_await(
    port: u16,
    expected_state: Option<String>,
    timeout_secs: Option<u64>,
) -> Result<OAuthLoopbackResult, String> {
    let bind = format!("127.0.0.1:{port}");
    let listener = TcpListener::bind(&bind)
        .await
        .map_err(|e| format!("bind {bind}: {e}"))?;

    let wait = Duration::from_secs(timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS));
    let accept = timeout(wait, listener.accept())
        .await
        .map_err(|_| "OAuth loopback timed out waiting for browser redirect".to_string())?
        .map_err(|e| format!("accept: {e}"))?;

    let (mut socket, _) = accept;
    let mut buf = vec![0u8; 8192];
    let n = timeout(Duration::from_secs(10), socket.read(&mut buf))
        .await
        .map_err(|_| "read timeout".to_string())?
        .map_err(|e| format!("read: {e}"))?;

    let request = String::from_utf8_lossy(&buf[..n]);
    let first_line = request.lines().next().unwrap_or("");
    // GET /callback?code=…&state=… HTTP/1.1
    let path_and_query = first_line
        .split_whitespace()
        .nth(1)
        .ok_or_else(|| format!("malformed request line: {first_line}"))?;

    let query = path_and_query
        .split_once('?')
        .map(|(_, q)| q)
        .unwrap_or("");

    let params = parse_query(query);
    let code = params
        .get("code")
        .cloned()
        .filter(|c| !c.is_empty())
        .ok_or_else(|| {
            let err = params.get("error").cloned().unwrap_or_default();
            if err.is_empty() {
                "OAuth redirect missing code".to_string()
            } else {
                format!(
                    "OAuth error: {err} {}",
                    params.get("error_description").cloned().unwrap_or_default()
                )
            }
        })?;

    if let Some(expected) = expected_state.as_ref().filter(|s| !s.is_empty()) {
        let got = params.get("state").map(String::as_str).unwrap_or("");
        if got != expected {
            let _ = write_html_response(
                &mut socket,
                400,
                "<h1>State mismatch</h1><p>Close this window and try again in Buzz.</p>",
            )
            .await;
            return Err("OAuth state mismatch".into());
        }
    }

    let _ = write_html_response(
        &mut socket,
        200,
        "<h1>Signed in</h1><p>You can close this window and return to Buzz.</p>",
    )
    .await;

    Ok(OAuthLoopbackResult {
        code,
        state: params.get("state").cloned(),
    })
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthLoopbackResult {
    pub code: String,
    pub state: Option<String>,
}

fn parse_query(query: &str) -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        map.insert(urlencoding_decode(k), urlencoding_decode(v));
    }
    map
}

fn urlencoding_decode(s: &str) -> String {
    // Minimal application/x-www-form-urlencoded decoder.
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                let hex = &s[i + 1..i + 3];
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v as char);
                    i += 3;
                } else {
                    out.push('%');
                    i += 1;
                }
            }
            c => {
                out.push(c as char);
                i += 1;
            }
        }
    }
    out
}

async fn write_html_response(
    socket: &mut tokio::net::TcpStream,
    status: u16,
    body: &str,
) -> Result<(), String> {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        _ => "Error",
    };
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    socket
        .write_all(response.as_bytes())
        .await
        .map_err(|e| format!("write: {e}"))?;
    let _ = socket.shutdown().await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_query_decodes_code() {
        let q = parse_query("code=abc%2Fdef&state=xyz+1");
        assert_eq!(q.get("code").map(String::as_str), Some("abc/def"));
        assert_eq!(q.get("state").map(String::as_str), Some("xyz 1"));
    }
}
