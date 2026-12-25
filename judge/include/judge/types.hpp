#pragma once

#include <stdexcept>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace judge {

// 1票の判定。Invalid はモデルの出力が読めなかった票
enum class Verdict { Clear, NotClear, Unsure, Invalid };

// 多数決の途中経過。Continue は「まだ決まらないので次の票を取る」
enum class TallyResult { Clear, NotClear, Undecided, Continue };

enum class EvidenceKind { Photo, Text };

// 3.4 の error.code と終了コードに対応する
enum class ErrorCode {
  Internal,            // 1
  InvalidInput,        // 2
  ImageUnreadable,     // 3
  OllamaUnreachable,   // 4
  OllamaHttpError,     // 5
  Timeout,             // 6
  ModelOutputInvalid,  // 7
};

struct OllamaSettings {
  std::string base_url;
  std::string model;
  int timeout_seconds = 300;
};

// judge.exe の入力(3.3)
struct JudgeInput {
  EvidenceKind kind = EvidenceKind::Text;
  std::string image_path;  // kind が Photo の時だけ使う。UTF-8
  std::string text;        // kind が Text の時だけ使う
  std::string criterion;
  std::string self_image;
  double temperature = 0.7;
  int votes = 3;
  OllamaSettings ollama;
};

struct Vote {
  Verdict verdict = Verdict::Invalid;
  std::string observation;
  std::string reason;
  long long elapsed_ms = 0;
};

// judge.exe の成功時の出力(3.4)。verdict は Continue にならない
struct JudgeOutput {
  TallyResult verdict = TallyResult::Undecided;
  std::string reason;
  std::string reflection;
  std::vector<Vote> votes;
  long long elapsed_ms = 0;
};

// 失敗はすべてこの例外で伝え、main で1回だけ JSON に変換する
class JudgeError : public std::runtime_error {
 public:
  JudgeError(ErrorCode code, const std::string& message);
  ErrorCode code() const;

 private:
  ErrorCode code_;
};

// 練習版で、中身を消した関数が投げる例外
class NotImplemented : public std::logic_error {
 public:
  explicit NotImplemented(const std::string& function_name);
};

std::string error_code_name(ErrorCode code);
int exit_code_for(ErrorCode code);
std::string verdict_name(Verdict verdict);
std::string final_verdict_name(TallyResult verdict);

// UTF-8 の文字数(コードポイント数)を数える
std::size_t utf8_length(const std::string& text);

// 標準入力の JSON を読み、範囲を確認する。不正なら JudgeError(InvalidInput)
JudgeInput parse_input(const std::string& json_text);

nlohmann::json output_to_json(const JudgeOutput& output);
nlohmann::json error_to_json(const JudgeError& error);

}  // namespace judge
