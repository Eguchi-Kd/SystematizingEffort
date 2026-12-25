#include <string>
#include <vector>

#include <catch2/catch_test_macros.hpp>
#include <catch2/generators/catch_generators.hpp>

#include "judge/tally.hpp"

using judge::TallyResult;
using judge::Verdict;

namespace {
// "CNUX" の文字列を票の列にする
std::vector<Verdict> votes_from(const std::string& letters) {
  std::vector<Verdict> votes;
  for (char c : letters) {
    if (c == 'C') votes.push_back(Verdict::Clear);
    if (c == 'N') votes.push_back(Verdict::NotClear);
    if (c == 'U') votes.push_back(Verdict::Unsure);
    if (c == 'X') votes.push_back(Verdict::Invalid);
  }
  return votes;
}

struct Row {
  std::string votes;
  int planned;
  TallyResult expected;
};
}  // namespace

// 7.2
TEST_CASE("tally: 7.2 の表", "[tally]") {
  auto row = GENERATE(values<Row>({
      {"", 3, TallyResult::Continue},
      {"C", 1, TallyResult::Clear},
      {"U", 1, TallyResult::Undecided},
      {"C", 3, TallyResult::Continue},
      {"CC", 3, TallyResult::Clear},
      {"NN", 3, TallyResult::NotClear},
      {"CN", 3, TallyResult::Continue},
      {"CNC", 3, TallyResult::Clear},
      {"CNU", 3, TallyResult::Undecided},
      {"U", 3, TallyResult::Continue},
      {"UX", 3, TallyResult::Undecided},
      {"CX", 3, TallyResult::Continue},
      {"CXX", 3, TallyResult::Undecided},
      {"CCNN", 5, TallyResult::Continue},
      {"CCUU", 5, TallyResult::Continue},
      {"CNUU", 5, TallyResult::Undecided},
  }));
  INFO("票: '" << row.votes << "' planned: " << row.planned);
  auto votes = votes_from(row.votes);
  CHECK(judge::tally(votes, row.planned) == row.expected);
}
