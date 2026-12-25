#include "judge/tally.hpp"

#include <algorithm>

namespace judge {

TallyResult tally(std::span<const Verdict> votes, int planned) {
  const int majority = planned / 2 + 1;
  const int clear = static_cast<int>(std::count(votes.begin(), votes.end(), Verdict::Clear));
  const int not_clear = static_cast<int>(std::count(votes.begin(), votes.end(), Verdict::NotClear));
  // 分母は常に planned。Unsure と Invalid はどちらにも数えない
  const int remaining = std::max(0, planned - static_cast<int>(votes.size()));

  if (clear >= majority) return TallyResult::Clear;
  if (not_clear >= majority) return TallyResult::NotClear;
  if (clear + remaining < majority && not_clear + remaining < majority) {
    return TallyResult::Undecided;
  }
  return TallyResult::Continue;
}

}  // namespace judge
