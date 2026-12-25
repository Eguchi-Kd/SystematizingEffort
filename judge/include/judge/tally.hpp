#pragma once

#include <span>

#include "judge/types.hpp"

namespace judge {

// 多数決の途中経過を判断する。planned は予定した票数で、過半数は planned / 2 + 1
TallyResult tally(std::span<const Verdict> votes, int planned);

}  // namespace judge
