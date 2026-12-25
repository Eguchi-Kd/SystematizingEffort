#pragma once

#include <string>

namespace judge {

struct HttpResponse {
  long status = 0;
  std::string body;
};

// HTTP 送信の窓口。テストでは偽物に差し替える
class IHttpClient {
 public:
  virtual ~IHttpClient() = default;
  // 接続できなければ JudgeError(OllamaUnreachable)、時間切れなら JudgeError(Timeout)
  virtual HttpResponse post_json(const std::string& url, const std::string& body,
                                 int timeout_seconds) = 0;
};

// libcurl で送信する。curl_global_init は main で1回だけ呼ぶ
class CurlHttpClient : public IHttpClient {
 public:
  HttpResponse post_json(const std::string& url, const std::string& body,
                         int timeout_seconds) override;
};

}  // namespace judge
