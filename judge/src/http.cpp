#include "judge/http.hpp"

#include <memory>

#include <curl/curl.h>

#include "judge/types.hpp"

namespace judge {

namespace {

// libcurl のハンドルを、スコープを抜けた時に必ず解放する
struct CurlEasyDeleter {
  void operator()(CURL* handle) const { curl_easy_cleanup(handle); }
};
struct CurlListDeleter {
  void operator()(curl_slist* list) const { curl_slist_free_all(list); }
};
using CurlEasy = std::unique_ptr<CURL, CurlEasyDeleter>;
using CurlList = std::unique_ptr<curl_slist, CurlListDeleter>;

// libcurl が受け取ったデータを、少しずつ呼び出して渡してくる
std::size_t append_body(char* data, std::size_t size, std::size_t count, void* user_data) {
  static_cast<std::string*>(user_data)->append(data, size * count);
  return size * count;
}

[[noreturn]] void throw_curl_error(CURLcode code, CURL* handle) {
  if (code == CURLE_OPERATION_TIMEDOUT) {
    // 接続できた後の時間切れだけを timeout にする。接続の5秒切れは「接続できない」
    curl_off_t connect_time = 0;
    curl_easy_getinfo(handle, CURLINFO_CONNECT_TIME_T, &connect_time);
    if (connect_time > 0) {
      throw JudgeError(ErrorCode::Timeout, "Ollama の応答が制限時間を超えました");
    }
  }
  throw JudgeError(ErrorCode::OllamaUnreachable,
                   std::string("Ollamaに接続できません: ") + curl_easy_strerror(code));
}

}  // namespace

HttpResponse CurlHttpClient::post_json(const std::string& url, const std::string& body,
                                       int timeout_seconds) {
  CurlEasy handle(curl_easy_init());
  if (!handle) throw JudgeError(ErrorCode::Internal, "libcurl のハンドルを作れません");
  CurlList headers(curl_slist_append(nullptr, "Content-Type: application/json"));
  std::string response_body;

  CURL* h = handle.get();
  curl_easy_setopt(h, CURLOPT_URL, url.c_str());
  curl_easy_setopt(h, CURLOPT_HTTPHEADER, headers.get());
  curl_easy_setopt(h, CURLOPT_POSTFIELDS, body.c_str());
  curl_easy_setopt(h, CURLOPT_POSTFIELDSIZE_LARGE, static_cast<curl_off_t>(body.size()));
  curl_easy_setopt(h, CURLOPT_CONNECTTIMEOUT, 5L);
  curl_easy_setopt(h, CURLOPT_TIMEOUT, static_cast<long>(timeout_seconds));
  curl_easy_setopt(h, CURLOPT_FOLLOWLOCATION, 0L);       // リダイレクトに従わない
  curl_easy_setopt(h, CURLOPT_NOPROXY, "*");             // プロキシを通さず、直接つなぐ
  curl_easy_setopt(h, CURLOPT_PROTOCOLS_STR, "http,https");
  curl_easy_setopt(h, CURLOPT_WRITEFUNCTION, append_body);
  curl_easy_setopt(h, CURLOPT_WRITEDATA, &response_body);

  CURLcode code = curl_easy_perform(h);
  if (code != CURLE_OK) throw_curl_error(code, h);

  long status = 0;
  curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE, &status);
  return HttpResponse{status, response_body};
}

}  // namespace judge
