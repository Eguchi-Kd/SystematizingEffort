cmake_minimum_required(VERSION 3.25)
project(judge LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(CURL CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(Catch2 3 CONFIG REQUIRED)

# 警告を出さないことを守るため、MSVC では警告をエラーとして扱う
function(judge_set_warnings target)
  if(MSVC)
    target_compile_options(${target} PRIVATE /utf-8 /W4 /WX /permissive-)
  else()
    target_compile_options(${target} PRIVATE -Wall -Wextra -Werror)
  endif()
endfunction()

# 判定のロジック本体。judge.exe とテストの両方から使う
add_library(judge_core STATIC
  src/types.cpp
  src/base64.cpp
  src/file.cpp
  src/request.cpp
  src/response.cpp
  src/tally.cpp
  src/http.cpp
  src/runner.cpp
)
target_include_directories(judge_core PUBLIC include)
target_link_libraries(judge_core PUBLIC CURL::libcurl nlohmann_json::nlohmann_json)
judge_set_warnings(judge_core)

add_executable(judge src/main.cpp)
target_link_libraries(judge PRIVATE judge_core)
judge_set_warnings(judge)

# テスト
enable_testing()
add_executable(judge_tests
  tests/test_base64.cpp
  tests/test_tally.cpp
  tests/test_file.cpp
  tests/test_input.cpp
  tests/test_request.cpp
  tests/test_response.cpp
  tests/test_runner.cpp
)
if(WIN32)
  # ctest は日本語のテスト名をコマンドライン引数で渡すので、UTF-8 で受け取れるようにする
  target_sources(judge_tests PRIVATE tests/utf8.manifest)
endif()
target_link_libraries(judge_tests PRIVATE judge_core Catch2::Catch2WithMain)
judge_set_warnings(judge_tests)

include(Catch)
catch_discover_tests(judge_tests DISCOVERY_MODE PRE_TEST)

# judge.exe を実際に起動し、日本語が UTF-8 のまま往復するかを確かめる。
# 偽の Ollama を Node で立てるので、本物の Ollama は不要
find_program(NODE_EXECUTABLE node)
if(NODE_EXECUTABLE)
  add_test(NAME e2e_utf8_roundtrip
    COMMAND ${NODE_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tests/e2e/roundtrip.mjs $<TARGET_FILE:judge>)
  set_tests_properties(e2e_utf8_roundtrip PROPERTIES TIMEOUT 300)
else()
  message(WARNING "node が見つからないため、e2e_utf8_roundtrip テストを登録しません")
endif()
