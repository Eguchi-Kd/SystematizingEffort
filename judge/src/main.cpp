// judge.exe: 標準入力の JSON 1つを読み、判定して、標準出力に JSON 1行を書く。
// ログは標準エラー出力にだけ書く。
#include <cstdio>
#include <exception>
#include <iostream>
#include <iterator>
#include <string>

#include <curl/curl.h>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#include "judge/http.hpp"
#include "judge/runner.hpp"
#include "judge/types.hpp"

namespace {

// Windows で改行や日本語が変換されないよう、標準入出力をバイナリにする
void use_binary_stdio() {
#ifdef _WIN32
  _setmode(_fileno(stdin), _O_BINARY);
  _setmode(_fileno(stdout), _O_BINARY);
#endif
}

void print_json_line(const nlohmann::json& value) {
  std::cout << value.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace) << '\n';
  std::cout.flush();
}

int fail(const judge::JudgeError& error) {
  std::cerr << "judge: " << judge::error_code_name(error.code()) << ": " << error.what() << '\n';
  print_json_line(judge::error_to_json(error));
  return judge::exit_code_for(error.code());
}

}  // namespace

int main() {
  use_binary_stdio();
  std::string input_text{std::istreambuf_iterator<char>(std::cin), std::istreambuf_iterator<char>()};

  if (curl_global_init(CURL_GLOBAL_DEFAULT) != CURLE_OK) {
    return fail(judge::JudgeError(judge::ErrorCode::Internal, "libcurl を初期化できません"));
  }
  int exit_code = 0;
  try {
    judge::JudgeInput input = judge::parse_input(input_text);
    judge::CurlHttpClient http;
    print_json_line(judge::output_to_json(judge::run_judge(input, http)));
  } catch (const judge::JudgeError& error) {
    exit_code = fail(error);
  } catch (const std::exception& error) {
    exit_code = fail(judge::JudgeError(judge::ErrorCode::Internal, error.what()));
  }
  curl_global_cleanup();
  return exit_code;
}
