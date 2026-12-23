import type { InterviewQuestion } from "../schema/interviewPrep";

export type InterviewQuestionRubric = Pick<
  InterviewQuestion,
  "rubricGuide" | "constraints" | "spaceComplexity" | "starRubric"
>;

export const QUESTION_RUBRICS: Record<string, InterviewQuestionRubric> = {
  "nc1": {
    "rubricGuide": "Use single-pass hash map tracking complement value (target - num) and index.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Use single-pass hash map tracking complement value (target - num) and index.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc2": {
    "rubricGuide": "Use 26-element integer frequency array or character count hash map.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Use 26-element integer frequency array or character count hash map.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc3": {
    "rubricGuide": "Use hash set to check seen status during array iteration.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Use hash set to check seen status during array iteration.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc4": {
    "rubricGuide": "Hash character frequency tuple or sorted string key in a map.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n * k)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n * k) runtime complexity with O(n * k) memory overhead.",
      "action": "Hash character frequency tuple or sorted string key in a map.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc5": {
    "rubricGuide": "Count frequencies then apply bucket sort indexed by frequency count.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Count frequencies then apply bucket sort indexed by frequency count.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc6": {
    "rubricGuide": "Prefix and suffix product passes storing running product directly in result array.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Prefix and suffix product passes storing running product directly in result array.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc7": {
    "rubricGuide": "Validate 9 rows, 9 columns, and 9 3x3 sub-boxes using bitmasks or hash sets.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(1) runtime complexity with O(1) memory overhead.",
      "action": "Validate 9 rows, 9 columns, and 9 3x3 sub-boxes using bitmasks or hash sets.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc8": {
    "rubricGuide": "Length-prefixed encoding format: `[len]#[string]` for unambiguous decoding.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Length-prefixed encoding format: `[len]#[string]` for unambiguous decoding.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc9": {
    "rubricGuide": "Store numbers in set; start sequence count only when `num - 1` is absent.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Arrays & Hashing pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Store numbers in set; start sequence count only when `num - 1` is absent.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc10": {
    "rubricGuide": "Two pointers from left and right skipping non-alphanumerics with case insensitivity.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Two Pointers pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Two pointers from left and right skipping non-alphanumerics with case insensitivity.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc11": {
    "rubricGuide": "Two pointers moving inwards based on sum comparison to target.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Two Pointers pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Two pointers moving inwards based on sum comparison to target.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc12": {
    "rubricGuide": "Sort array, fix first element, and run two pointers for remaining two with duplicate skipping.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Two Pointers pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2) runtime complexity with O(1) memory overhead.",
      "action": "Sort array, fix first element, and run two pointers for remaining two with duplicate skipping.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc13": {
    "rubricGuide": "Two pointers at edges, advance pointer with smaller height to maximize area.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Two Pointers pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Two pointers at edges, advance pointer with smaller height to maximize area.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc14": {
    "rubricGuide": "Two pointers maintaining leftMax and rightMax tracking trapped units.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Two Pointers pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Two pointers maintaining leftMax and rightMax tracking trapped units.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc15": {
    "rubricGuide": "Track minimum price seen so far and update maximum profit.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Sliding Window pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Track minimum price seen so far and update maximum profit.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc16": {
    "rubricGuide": "Sliding window with character index map to contract left boundary on duplicates.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(min(m,n))",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Sliding Window pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(min(m,n)) memory overhead.",
      "action": "Sliding window with character index map to contract left boundary on duplicates.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc17": {
    "rubricGuide": "Window length minus max frequency must be <= k; slide window accordingly.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Sliding Window pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Window length minus max frequency must be <= k; slide window accordingly.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc18": {
    "rubricGuide": "Fixed-size sliding window comparing character count array matching s1 length.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Sliding Window pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Fixed-size sliding window comparing character count array matching s1 length.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc19": {
    "rubricGuide": "Sliding window tracking matched unique character counts against target frequency.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(m)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Sliding Window pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(m) memory overhead.",
      "action": "Sliding window tracking matched unique character counts against target frequency.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc20": {
    "rubricGuide": "Monotonic decreasing deque holding indices within current window.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(k)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Sliding Window pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(k) memory overhead.",
      "action": "Monotonic decreasing deque holding indices within current window.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc21": {
    "rubricGuide": "Stack matching open brackets against closing bracket map.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Stack matching open brackets against closing bracket map.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc22": {
    "rubricGuide": "Primary stack paired with auxiliary minimum tracking stack.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(1) runtime complexity with O(n) memory overhead.",
      "action": "Primary stack paired with auxiliary minimum tracking stack.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc23": {
    "rubricGuide": "Stack pushing operands and evaluating binary operators on pop.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Stack pushing operands and evaluating binary operators on pop.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc24": {
    "rubricGuide": "Backtracking adding '(' when open < n and ')' when close < open.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(4^n / sqrt(n)) runtime complexity with O(n) memory overhead.",
      "action": "Backtracking adding '(' when open < n and ')' when close < open.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc25": {
    "rubricGuide": "Monotonic decreasing stack storing indices waiting for warmer day.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Monotonic decreasing stack storing indices waiting for warmer day.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc26": {
    "rubricGuide": "Sort cars by position descending, compute time to target, stack merge fleets.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(n) memory overhead.",
      "action": "Sort cars by position descending, compute time to target, stack merge fleets.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc27": {
    "rubricGuide": "Monotonic increasing stack calculating width when popping taller bars.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Stack pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Monotonic increasing stack calculating width when popping taller bars.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc28": {
    "rubricGuide": "Standard low/high pointers with midpoint `low + (high - low) / 2`.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(1) memory overhead.",
      "action": "Standard low/high pointers with midpoint `low + (high - low) / 2`.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc29": {
    "rubricGuide": "Treat m x n matrix as 1D array of length m*n using row = idx / n and col = idx % n.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(log(m*n)) runtime complexity with O(1) memory overhead.",
      "action": "Treat m x n matrix as 1D array of length m*n using row = idx / n and col = idx % n.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc30": {
    "rubricGuide": "Binary search on eating speed k between 1 and max(piles).",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(n log m) runtime complexity with O(1) memory overhead.",
      "action": "Binary search on eating speed k between 1 and max(piles).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc31": {
    "rubricGuide": "Compare mid with high pointer to eliminate sorted half.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(1) memory overhead.",
      "action": "Compare mid with high pointer to eliminate sorted half.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc32": {
    "rubricGuide": "Identify which half is strictly sorted and test if target falls in range.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(1) memory overhead.",
      "action": "Identify which half is strictly sorted and test if target falls in range.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc33": {
    "rubricGuide": "Hash map of keys to arrays of timestamped values; binary search on timestamps.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(n) memory overhead.",
      "action": "Hash map of keys to arrays of timestamped values; binary search on timestamps.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc34": {
    "rubricGuide": "Binary search partition on smaller array ensuring maxLeft <= minRight across both.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Binary Search pattern under tight complexity bounds.",
      "task": "Achieve target O(log(min(m,n))) runtime complexity with O(1) memory overhead.",
      "action": "Binary search partition on smaller array ensuring maxLeft <= minRight across both.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc35": {
    "rubricGuide": "Three pointers (prev, curr, next) iterating node by node.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Three pointers (prev, curr, next) iterating node by node.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc36": {
    "rubricGuide": "Dummy head pointer splicing nodes in non-decreasing order.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n + m) runtime complexity with O(1) memory overhead.",
      "action": "Dummy head pointer splicing nodes in non-decreasing order.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc37": {
    "rubricGuide": "Find midpoint with fast/slow pointers, reverse second half, weave two halves together.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Find midpoint with fast/slow pointers, reverse second half, weave two halves together.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc38": {
    "rubricGuide": "Two pointers separated by n nodes advancing to end with dummy head.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Two pointers separated by n nodes advancing to end with dummy head.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc39": {
    "rubricGuide": "Interleave copied nodes next to originals, assign randoms, then unweave.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Interleave copied nodes next to originals, assign randoms, then unweave.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc40": {
    "rubricGuide": "Elementary addition with carry variable creating new result nodes.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(max(n,m)) runtime complexity with O(1) memory overhead.",
      "action": "Elementary addition with carry variable creating new result nodes.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc41": {
    "rubricGuide": "Floyd's Tortoise and Hare fast/slow pointer cycle detection.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Floyd's Tortoise and Hare fast/slow pointer cycle detection.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc42": {
    "rubricGuide": "Cycle detection treating array values as next pointers in a linked list.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Cycle detection treating array values as next pointers in a linked list.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc43": {
    "rubricGuide": "Doubly linked list paired with hash map for O(1) get and put eviction.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(c)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(1) runtime complexity with O(c) memory overhead.",
      "action": "Doubly linked list paired with hash map for O(1) get and put eviction.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc44": {
    "rubricGuide": "Min-heap storing k node heads, popping min and pushing next.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(k)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n log k) runtime complexity with O(k) memory overhead.",
      "action": "Min-heap storing k node heads, popping min and pushing next.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc45": {
    "rubricGuide": "Count k nodes ahead, reverse group in-place, and connect boundaries.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Linked List pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Count k nodes ahead, reverse group in-place, and connect boundaries.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc46": {
    "rubricGuide": "Recursively swap left and right child pointers down to leaves.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "Recursively swap left and right child pointers down to leaves.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc47": {
    "rubricGuide": "DFS returning 1 + max(depth(left), depth(right)).",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "DFS returning 1 + max(depth(left), depth(right)).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc48": {
    "rubricGuide": "Postorder traversal calculating left_height + right_height at each node.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "Postorder traversal calculating left_height + right_height at each node.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc49": {
    "rubricGuide": "Bottom-up DFS returning -1 if height difference between subtrees > 1.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "Bottom-up DFS returning -1 if height difference between subtrees > 1.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc50": {
    "rubricGuide": "Simultaneous DFS asserting value equality and structural parity.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "Simultaneous DFS asserting value equality and structural parity.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc51": {
    "rubricGuide": "DFS on main tree calling isSameTree helper on every matching root.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n * m) runtime complexity with O(h) memory overhead.",
      "action": "DFS on main tree calling isSameTree helper on every matching root.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc52": {
    "rubricGuide": "Traverse left if both values < root, right if both > root; return split node.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(h) runtime complexity with O(1) memory overhead.",
      "action": "Traverse left if both values < root, right if both > root; return split node.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc53": {
    "rubricGuide": "BFS with queue processing current level length in batches.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "BFS with queue processing current level length in batches.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc54": {
    "rubricGuide": "Level-order traversal capturing the last node of each level queue.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "Level-order traversal capturing the last node of each level queue.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc55": {
    "rubricGuide": "DFS passing running maximum down tree, incrementing count when node.val >= max.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "DFS passing running maximum down tree, incrementing count when node.val >= max.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc56": {
    "rubricGuide": "DFS validating values stay strictly within (minLimit, maxLimit) boundaries.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "DFS validating values stay strictly within (minLimit, maxLimit) boundaries.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc57": {
    "rubricGuide": "Inorder traversal yielding sorted elements; stop when kth visited.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(h + k) runtime complexity with O(h) memory overhead.",
      "action": "Inorder traversal yielding sorted elements; stop when kth visited.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc58": {
    "rubricGuide": "Root is first in preorder; lookup root in inorder map to partition left and right subtrees.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Root is first in preorder; lookup root in inorder map to partition left and right subtrees.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc59": {
    "rubricGuide": "Postorder DFS returning max single-branch gain while updating global max path sum.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(h)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(h) memory overhead.",
      "action": "Postorder DFS returning max single-branch gain while updating global max path sum.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc60": {
    "rubricGuide": "Preorder traversal with '#' null markers for deterministic string decoding.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Trees pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Preorder traversal with '#' null markers for deterministic string decoding.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc61": {
    "rubricGuide": "Node with 26-element child array/map and isEndOfWord boolean flag.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * 26)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Tries pattern under tight complexity bounds.",
      "task": "Achieve target O(m) runtime complexity with O(m * 26) memory overhead.",
      "action": "Node with 26-element child array/map and isEndOfWord boolean flag.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc62": {
    "rubricGuide": "Trie with DFS branch traversal when encountering '.' wildcard character.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * 26)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Tries pattern under tight complexity bounds.",
      "task": "Achieve target O(m) runtime complexity with O(m * 26) memory overhead.",
      "action": "Trie with DFS branch traversal when encountering '.' wildcard character.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc63": {
    "rubricGuide": "Trie built from word list + backtracking DFS on 2D grid with in-place character masking.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(words)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Tries pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n * 4^l) runtime complexity with O(words) memory overhead.",
      "action": "Trie built from word list + backtracking DFS on 2D grid with in-place character masking.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc64": {
    "rubricGuide": "Maintain min-heap of size k; top element is always kth largest.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(k)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(log k) runtime complexity with O(k) memory overhead.",
      "action": "Maintain min-heap of size k; top element is always kth largest.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc65": {
    "rubricGuide": "Max-heap popping two largest stones, pushing difference until <= 1 remain.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(n) memory overhead.",
      "action": "Max-heap popping two largest stones, pushing difference until <= 1 remain.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc66": {
    "rubricGuide": "Max-heap of size k tracking Euclidean distance or QuickSelect partition.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(k)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(n log k) runtime complexity with O(k) memory overhead.",
      "action": "Max-heap of size k tracking Euclidean distance or QuickSelect partition.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc67": {
    "rubricGuide": "QuickSelect partition algorithm with random pivot or Min-Heap of size k.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "QuickSelect partition algorithm with random pivot or Min-Heap of size k.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc68": {
    "rubricGuide": "Greedy max-frequency math: (maxFreq - 1) * (n + 1) + maxCount.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Greedy max-frequency math: (maxFreq - 1) * (n + 1) + maxCount.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc69": {
    "rubricGuide": "Min/Max-heap k-way merge of recent tweets from followed users.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(u + t)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(k log f) runtime complexity with O(u + t) memory overhead.",
      "action": "Min/Max-heap k-way merge of recent tweets from followed users.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc70": {
    "rubricGuide": "Two heaps: max-heap for lower half, min-heap for upper half, balanced within size 1.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Heap / Priority Queue pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(n) memory overhead.",
      "action": "Two heaps: max-heap for lower half, min-heap for upper half, balanced within size 1.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc71": {
    "rubricGuide": "Backtracking deciding to include or exclude current element at each index.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(2^n) runtime complexity with O(n) memory overhead.",
      "action": "Backtracking deciding to include or exclude current element at each index.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc72": {
    "rubricGuide": "Include current number repeatedly until target exceeded, or skip to next index.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(t)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(2^t) runtime complexity with O(t) memory overhead.",
      "action": "Include current number repeatedly until target exceeded, or skip to next index.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc73": {
    "rubricGuide": "Backtracking with boolean visited array or in-place element swapping.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(n!) runtime complexity with O(n) memory overhead.",
      "action": "Backtracking with boolean visited array or in-place element swapping.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc74": {
    "rubricGuide": "Sort input array; skip duplicate elements when branching on exclusion.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(2^n) runtime complexity with O(n) memory overhead.",
      "action": "Sort input array; skip duplicate elements when branching on exclusion.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc75": {
    "rubricGuide": "Sort input array; skip `candidates[i] === candidates[i-1]` in recursive loop.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(2^n) runtime complexity with O(n) memory overhead.",
      "action": "Sort input array; skip `candidates[i] === candidates[i-1]` in recursive loop.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc76": {
    "rubricGuide": "Grid DFS matching characters, marking visited cells temporarily with '#'.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(l)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(n * m * 4^l) runtime complexity with O(l) memory overhead.",
      "action": "Grid DFS matching characters, marking visited cells temporarily with '#'.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc77": {
    "rubricGuide": "Partition string if prefix is palindrome; recurse on remaining suffix.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(n * 2^n) runtime complexity with O(n) memory overhead.",
      "action": "Partition string if prefix is palindrome; recurse on remaining suffix.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc78": {
    "rubricGuide": "DFS mapping digits to character strings via keypad lookup table.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(4^n) runtime complexity with O(n) memory overhead.",
      "action": "DFS mapping digits to character strings via keypad lookup table.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc79": {
    "rubricGuide": "Column and diagonal tracking sets (r + c, r - c) placing queens row by row.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Backtracking pattern under tight complexity bounds.",
      "task": "Achieve target O(n!) runtime complexity with O(n) memory overhead.",
      "action": "Column and diagonal tracking sets (r + c, r - c) placing queens row by row.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc80": {
    "rubricGuide": "DFS or BFS flood-fill sinking visited land ('1' -> '0').",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "DFS or BFS flood-fill sinking visited land ('1' -> '0').",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc81": {
    "rubricGuide": "DFS returning 1 + sum of connected 4-directional land cells.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "DFS returning 1 + sum of connected 4-directional land cells.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc82": {
    "rubricGuide": "DFS or BFS using map of original node pointers to cloned node pointers.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(v + e) runtime complexity with O(v) memory overhead.",
      "action": "DFS or BFS using map of original node pointers to cloned node pointers.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc83": {
    "rubricGuide": "Multi-source BFS starting from all gates (0) simultaneously.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "Multi-source BFS starting from all gates (0) simultaneously.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc84": {
    "rubricGuide": "Multi-source BFS from rotten oranges, tracking minutes until all fresh infected.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "Multi-source BFS from rotten oranges, tracking minutes until all fresh infected.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc85": {
    "rubricGuide": "Two BFS/DFS runs starting backwards from Pacific and Atlantic borders.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "Two BFS/DFS runs starting backwards from Pacific and Atlantic borders.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc86": {
    "rubricGuide": "DFS from un-capturable border 'O's marking them safe; flip remaining.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "DFS from un-capturable border 'O's marking them safe; flip remaining.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc87": {
    "rubricGuide": "Topological sort via Kahn's in-degree algorithm or DFS cycle detection.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v + e)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(v + e) runtime complexity with O(v + e) memory overhead.",
      "action": "Topological sort via Kahn's in-degree algorithm or DFS cycle detection.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc88": {
    "rubricGuide": "Kahn's BFS appending 0-in-degree nodes to topological order list.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v + e)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(v + e) runtime complexity with O(v + e) memory overhead.",
      "action": "Kahn's BFS appending 0-in-degree nodes to topological order list.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc89": {
    "rubricGuide": "Tree condition: exactly v - 1 edges and 0 cycles (Union-Find or DFS).",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(v + e) runtime complexity with O(v) memory overhead.",
      "action": "Tree condition: exactly v - 1 edges and 0 cycles (Union-Find or DFS).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc90": {
    "rubricGuide": "Union-Find with path compression counting remaining disjoint sets.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(v + e) runtime complexity with O(v) memory overhead.",
      "action": "Union-Find with path compression counting remaining disjoint sets.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc91": {
    "rubricGuide": "Union-Find identifying the first edge whose nodes share the same root.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Union-Find identifying the first edge whose nodes share the same root.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc92": {
    "rubricGuide": "BFS shortest path with intermediate wildcard patterns `h*t`.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(m^2 * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(m^2 * n) runtime complexity with O(m^2 * n) memory overhead.",
      "action": "BFS shortest path with intermediate wildcard patterns `h*t`.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc93": {
    "rubricGuide": "Hierholzer's Eulerian path algorithm using min-heaps for lexical airport order.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(v + e)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Advanced Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(e log e) runtime complexity with O(v + e) memory overhead.",
      "action": "Hierholzer's Eulerian path algorithm using min-heaps for lexical airport order.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc94": {
    "rubricGuide": "Prim's Minimum Spanning Tree algorithm using min-heap for Manhattan distances.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n^2)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Advanced Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2 log n) runtime complexity with O(n^2) memory overhead.",
      "action": "Prim's Minimum Spanning Tree algorithm using min-heap for Manhattan distances.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc95": {
    "rubricGuide": "Dijkstra's shortest path algorithm using priority queue.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v + e)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Advanced Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(e log v) runtime complexity with O(v + e) memory overhead.",
      "action": "Dijkstra's shortest path algorithm using priority queue.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc96": {
    "rubricGuide": "Modified Dijkstra on grid prioritizing lowest elevation water levels.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n^2)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Advanced Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2 log n) runtime complexity with O(n^2) memory overhead.",
      "action": "Modified Dijkstra on grid prioritizing lowest elevation water levels.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc97": {
    "rubricGuide": "Build directed graph from adjacent words; topological sort for valid alphabet order.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Advanced Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(c) runtime complexity with O(1) memory overhead.",
      "action": "Build directed graph from adjacent words; topological sort for valid alphabet order.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc98": {
    "rubricGuide": "Bellman-Ford algorithm executed for k + 1 rounds.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(v)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Advanced Graphs pattern under tight complexity bounds.",
      "task": "Achieve target O(k * e) runtime complexity with O(v) memory overhead.",
      "action": "Bellman-Ford algorithm executed for k + 1 rounds.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc99": {
    "rubricGuide": "Fibonacci state transition: dp[i] = dp[i-1] + dp[i-2].",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Fibonacci state transition: dp[i] = dp[i-1] + dp[i-2].",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc100": {
    "rubricGuide": "dp[i] = cost[i] + min(dp[i-1], dp[i-2]) with constant space.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "dp[i] = cost[i] + min(dp[i-1], dp[i-2]) with constant space.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc101": {
    "rubricGuide": "dp[i] = max(dp[i-1], nums[i] + dp[i-2]) tracking two prior values.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "dp[i] = max(dp[i-1], nums[i] + dp[i-2]) tracking two prior values.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc102": {
    "rubricGuide": "Circular array: run House Robber on nums[0..n-2] and nums[1..n-1].",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Circular array: run House Robber on nums[0..n-2] and nums[1..n-1].",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc103": {
    "rubricGuide": "Expand around centers for both odd and even palindrome lengths.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2) runtime complexity with O(1) memory overhead.",
      "action": "Expand around centers for both odd and even palindrome lengths.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc104": {
    "rubricGuide": "Expand around all 2n-1 centers counting valid palindrome matches.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2) runtime complexity with O(1) memory overhead.",
      "action": "Expand around all 2n-1 centers counting valid palindrome matches.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc105": {
    "rubricGuide": "dp[i] sums single digit if 1-9 and two-digit combinations if 10-26.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "dp[i] sums single digit if 1-9 and two-digit combinations if 10-26.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc106": {
    "rubricGuide": "Unbounded knapsack: dp[a] = min(dp[a], 1 + dp[a - c]).",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(amount)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(amount * n) runtime complexity with O(amount) memory overhead.",
      "action": "Unbounded knapsack: dp[a] = min(dp[a], 1 + dp[a - c]).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc107": {
    "rubricGuide": "Maintain running minProduct and maxProduct multiplying each num.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Maintain running minProduct and maxProduct multiplying each num.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc108": {
    "rubricGuide": "dp[i] true if dp[j] true and s[j..i] exists in dictionary.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2 * k) runtime complexity with O(n) memory overhead.",
      "action": "dp[i] true if dp[j] true and s[j..i] exists in dictionary.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc109": {
    "rubricGuide": "Patience sorting / binary search replacement in tails array.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(n) memory overhead.",
      "action": "Patience sorting / binary search replacement in tails array.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc110": {
    "rubricGuide": "0/1 Knapsack testing if subset sums to totalSum / 2.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(target)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 1-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n * target) runtime complexity with O(target) memory overhead.",
      "action": "0/1 Knapsack testing if subset sums to totalSum / 2.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc111": {
    "rubricGuide": "Grid DP: dp[r][c] = dp[r-1][c] + dp[r][c-1] with 1D array optimization.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(n) memory overhead.",
      "action": "Grid DP: dp[r][c] = dp[r-1][c] + dp[r][c-1] with 1D array optimization.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc112": {
    "rubricGuide": "Match: 1 + dp[i-1][j-1]; mismatch: max(dp[i-1][j], dp[i][j-1]).",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(min(m,n))",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(min(m,n)) memory overhead.",
      "action": "Match: 1 + dp[i-1][j-1]; mismatch: max(dp[i-1][j], dp[i][j-1]).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc113": {
    "rubricGuide": "Three states: Buying, Selling, and Cooldown.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Three states: Buying, Selling, and Cooldown.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc114": {
    "rubricGuide": "Outer loop over coins, inner loop over amounts to compute unique combinations.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(amount)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n * amount) runtime complexity with O(amount) memory overhead.",
      "action": "Outer loop over coins, inner loop over amounts to compute unique combinations.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc115": {
    "rubricGuide": "Convert to subset sum problem: target + totalSum must be even.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(sum)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n * sum) runtime complexity with O(sum) memory overhead.",
      "action": "Convert to subset sum problem: target + totalSum must be even.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc116": {
    "rubricGuide": "dp[i][j] true if prefix matched from s1[i-1] or s2[j-1].",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(n) memory overhead.",
      "action": "dp[i][j] true if prefix matched from s1[i-1] or s2[j-1].",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc117": {
    "rubricGuide": "DFS with memoization table on DAG formed by increasing neighbor values.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "DFS with memoization table on DAG formed by increasing neighbor values.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc118": {
    "rubricGuide": "Match: dp[i-1][j-1] + dp[i-1][j]; mismatch: dp[i-1][j].",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(n) memory overhead.",
      "action": "Match: dp[i-1][j-1] + dp[i-1][j]; mismatch: dp[i-1][j].",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc119": {
    "rubricGuide": "1 + min(insert, delete, replace) when characters differ.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(min(m,n))",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(min(m,n)) memory overhead.",
      "action": "1 + min(insert, delete, replace) when characters differ.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc120": {
    "rubricGuide": "Interval DP: pick the last balloon to burst in range (left, right).",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n^2)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(n^3) runtime complexity with O(n^2) memory overhead.",
      "action": "Interval DP: pick the last balloon to burst in range (left, right).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc121": {
    "rubricGuide": "Handle '*' as zero occurrences or one-or-more occurrences via subproblem lookback.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(m * n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal 2-D DP pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(m * n) memory overhead.",
      "action": "Handle '*' as zero occurrences or one-or-more occurrences via subproblem lookback.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc122": {
    "rubricGuide": "Kadane's algorithm resetting running sum when negative.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Kadane's algorithm resetting running sum when negative.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc123": {
    "rubricGuide": "Track furthest reachable index or shift target goalpost backwards.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Track furthest reachable index or shift target goalpost backwards.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc124": {
    "rubricGuide": "BFS style greedy window tracking current jump reach and next max reach.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "BFS style greedy window tracking current jump reach and next max reach.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc125": {
    "rubricGuide": "Total gas >= total cost guarantees solution; reset start whenever running tank drops below 0.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Total gas >= total cost guarantees solution; reset start whenever running tank drops below 0.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc126": {
    "rubricGuide": "Count frequencies in TreeMap/sorted map; form consecutive groups from smallest key.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(n) memory overhead.",
      "action": "Count frequencies in TreeMap/sorted map; form consecutive groups from smallest key.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc127": {
    "rubricGuide": "Filter out triplets where any element > target; verify remaining elements cover target values.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Filter out triplets where any element > target; verify remaining elements cover target values.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc128": {
    "rubricGuide": "Map last occurrence of each char; expand current partition to max of last occurrences.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Map last occurrence of each char; expand current partition to max of last occurrences.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc129": {
    "rubricGuide": "Track range of open parenthesis counts [cMin, cMax] handling '*' flexibly.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Greedy pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Track range of open parenthesis counts [cMin, cMax] handling '*' flexibly.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc130": {
    "rubricGuide": "Append intervals before, merge overlapping intervals, then append intervals after.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Intervals pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Append intervals before, merge overlapping intervals, then append intervals after.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc131": {
    "rubricGuide": "Sort by start time; merge into previous interval if start <= prev.end.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Intervals pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(n) memory overhead.",
      "action": "Sort by start time; merge into previous interval if start <= prev.end.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc132": {
    "rubricGuide": "Sort by end time; greedily keep interval that ends earliest to minimize removals.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Intervals pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(1) memory overhead.",
      "action": "Sort by end time; greedily keep interval that ends earliest to minimize removals.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc133": {
    "rubricGuide": "Sort by start time; return false if any adjacent intervals overlap.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Intervals pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(1) memory overhead.",
      "action": "Sort by start time; return false if any adjacent intervals overlap.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc134": {
    "rubricGuide": "Chronological two-pointer approach comparing sorted start and end arrays.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Intervals pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n) runtime complexity with O(n) memory overhead.",
      "action": "Chronological two-pointer approach comparing sorted start and end arrays.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc135": {
    "rubricGuide": "Sort queries and intervals; use min-heap indexed by interval size.",
    "constraints": [
      "Input constraints standard for Hard LeetCode problems."
    ],
    "spaceComplexity": "O(n + q)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Intervals pattern under tight complexity bounds.",
      "task": "Achieve target O(n log n + q log q) runtime complexity with O(n + q) memory overhead.",
      "action": "Sort queries and intervals; use min-heap indexed by interval size.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc136": {
    "rubricGuide": "Transpose matrix across diagonal then reverse each row.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(n^2) runtime complexity with O(1) memory overhead.",
      "action": "Transpose matrix across diagonal then reverse each row.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc137": {
    "rubricGuide": "Four boundary pointers (top, bottom, left, right) traversing perimeter inwards.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(1) memory overhead.",
      "action": "Four boundary pointers (top, bottom, left, right) traversing perimeter inwards.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc138": {
    "rubricGuide": "Use first row and column as flag markers; track col0 status in separate boolean.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(m * n) runtime complexity with O(1) memory overhead.",
      "action": "Use first row and column as flag markers; track col0 status in separate boolean.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc139": {
    "rubricGuide": "Floyd's cycle detection comparing sum of squared digits of slow and fast.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(1) memory overhead.",
      "action": "Floyd's cycle detection comparing sum of squared digits of slow and fast.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc140": {
    "rubricGuide": "Add carry from right; early return when digit < 9.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Add carry from right; early return when digit < 9.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc141": {
    "rubricGuide": "Binary exponentiation squaring base and halving exponent.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(log n) runtime complexity with O(1) memory overhead.",
      "action": "Binary exponentiation squaring base and halving exponent.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc142": {
    "rubricGuide": "Elementary multiplication placing product of num1[i] and num2[j] at indices i+j and i+j+1.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n + m)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(n * m) runtime complexity with O(n + m) memory overhead.",
      "action": "Elementary multiplication placing product of num1[i] and num2[j] at indices i+j and i+j+1.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc143": {
    "rubricGuide": "Store points in frequency map; query diagonals and assert matching adjacent points.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Math & Geometry pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "Store points in frequency map; query diagonals and assert matching adjacent points.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc144": {
    "rubricGuide": "XOR all elements together: a ^ a = 0 and a ^ 0 = a.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "XOR all elements together: a ^ a = 0 and a ^ 0 = a.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc145": {
    "rubricGuide": "Brian Kernighan's algorithm: `n &= (n - 1)` clears lowest set bit.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(1) runtime complexity with O(1) memory overhead.",
      "action": "Brian Kernighan's algorithm: `n &= (n - 1)` clears lowest set bit.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc146": {
    "rubricGuide": "dp[i] = dp[i >> 1] + (i & 1).",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(n) memory overhead.",
      "action": "dp[i] = dp[i >> 1] + (i & 1).",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc147": {
    "rubricGuide": "Iterate 32 bits, shift result left, bitwise OR with `n & 1`, shift n right.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(1) runtime complexity with O(1) memory overhead.",
      "action": "Iterate 32 bits, shift result left, bitwise OR with `n & 1`, shift n right.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc148": {
    "rubricGuide": "Gauss sum `n * (n + 1) / 2` minus array sum, or XOR range 0..n with array.",
    "constraints": [
      "Input constraints standard for Easy LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(n) runtime complexity with O(1) memory overhead.",
      "action": "Gauss sum `n * (n + 1) / 2` minus array sum, or XOR range 0..n with array.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc149": {
    "rubricGuide": "Bitwise XOR for addition without carry; AND shifted left by 1 for carry.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(1) runtime complexity with O(1) memory overhead.",
      "action": "Bitwise XOR for addition without carry; AND shifted left by 1 for carry.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "nc150": {
    "rubricGuide": "Pop last digit and push to result checking for 32-bit signed overflow.",
    "constraints": [
      "Input constraints standard for Medium LeetCode problems."
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Encountered problem requiring optimal Bit Manipulation pattern under tight complexity bounds.",
      "task": "Achieve target O(log x) runtime complexity with O(1) memory overhead.",
      "action": "Pop last digit and push to result checking for 32-bit signed overflow.",
      "result": "Verify your solution passes edge cases and explain the achieved time and space complexity."
    }
  },
  "sd1": {
    "rubricGuide": "Key Components: Base62 encoding service, distributed counter/KGS (Key Generation Service), distributed cache (Redis) for hot URLs, NoSQL or RDBMS with hash index. Constraints: 100M URLs/day (1,200 writes/sec, 12,000 reads/sec), read-heavy (10:1), 500TB storage over 5 years. Trade-offs: In-memory counter vs pre-generated keys; single-region Redis vs active-active multi-region replication.",
    "constraints": [
      "Latency < 15ms redirect",
      "High availability (99.99%)",
      "Eventual consistency for analytics"
    ],
    "spaceComplexity": "Distributed memory cache + persistent store",
    "starRubric": {
      "situation": "High-volume link generation requiring predictable sub-20ms global redirect latency.",
      "task": "Architect fault-tolerant URL shortening service handling 10:1 read/write asymmetry.",
      "action": "Explain how you would deploy a pre-generated Base62 key pool with cluster Redis caching and CDN edge routing.",
      "result": "State your measured outcome (availability, tail redirect latency) using your own numbers."
    }
  },
  "sd2": {
    "rubricGuide": "Key Components: Feed generation service, social graph service, timeline cache (Redis sorted sets), user posting service. Constraints: 300M DAU, 500M tweets/day, average 200 followers per user, celebrity users with 50M+ followers. Trade-offs: Fan-out on write (push model for regular users) vs fan-out on read (pull model for celebrities/high-follower accounts) to prevent write amplification.",
    "constraints": [
      "Timeline generation latency < 200ms",
      "Feed delivery within 5 seconds of posting"
    ],
    "spaceComplexity": "In-memory sorted sets (top 800 tweets per active user)",
    "starRubric": {
      "situation": "Real-time timeline delivery suffering from fan-out write storms on high-follower accounts.",
      "task": "Eliminate write amplification while maintaining sub-200ms timeline assembly.",
      "action": "Describe how you would implement a hybrid push/pull fan-out architecture isolating high-follower accounts.",
      "result": "State your measured outcome (queue lag reduction, tail timeline render latency) using your own numbers."
    }
  },
  "sd3": {
    "rubricGuide": "Key Components: API Gateway filter, Redis cluster with Lua scripts, token bucket/sliding window log algorithm, fallback local memory limiter. Constraints: 1M requests/second, microsecond decision latency, zero false-negative drops. Trade-offs: Token bucket vs sliding window log; local in-memory synchronization vs centralized Redis atomic operations.",
    "constraints": [
      "Decision latency < 2ms",
      "Fault tolerance: fail-open vs fail-closed policy"
    ],
    "spaceComplexity": "O(users * rate_rules)",
    "starRubric": {
      "situation": "Public API vulnerable to credential stuffing and DDoS traffic spikes.",
      "task": "Deploy a low-latency rate limiter enforcing per-client and per-IP tiered quotas.",
      "action": "Explain how you would implement a Redis cluster sliding window log with Lua atomicity and local process fallback.",
      "result": "State your measured outcome (downstream protection, added roundtrip API latency) using your own numbers."
    }
  },
  "sd4": {
    "rubricGuide": "Key Components: Consistent hashing ring with virtual nodes, SSTables and LSM-Trees, write-ahead logging (WAL), gossip protocol for failure detection, vector clocks for conflict resolution. Constraints: Highly scalable write throughput, tunable consistency (CAP theorem: AP preference). Trade-offs: Read repair vs anti-entropy with Merkle trees; quorum parameters (R + W > N).",
    "constraints": [
      "Sub-5ms read/write latency",
      "Zero single point of failure",
      "Tunable consistency"
    ],
    "spaceComplexity": "Distributed storage across partitions",
    "starRubric": {
      "situation": "Mission-critical state store requiring write availability during network partitions.",
      "task": "Architect Dynamo-style peer-to-peer storage engine with tunable quorum parameters.",
      "action": "Describe how you would configure consistent hashing with virtual nodes and vector clock conflict detection.",
      "result": "State your measured outcome (node-failure availability, quorum consistency verification) using your own numbers."
    }
  },
  "sd5": {
    "rubricGuide": "Key Components: WebSocket gateway servers, presence service, Apache Kafka / RabbitMQ message bus, Cassandra/ScyllaDB message archive, push notification service. Constraints: 50M concurrent connections, 100k messages/second. Trade-offs: Long polling vs WebSockets; global message ordering vs per-chat room ordering.",
    "constraints": [
      "End-to-end delivery < 100ms",
      "Guaranteed delivery semantics",
      "Offline message sync"
    ],
    "spaceComplexity": "Distributed connection session table",
    "starRubric": {
      "situation": "Chat delivery bottlenecks causing disconnect storms and out-of-order message receipts.",
      "task": "Build scalable WebSocket routing layer with distributed presence tracking.",
      "action": "Explain how you would deploy a Redis Pub/Sub connection registry backed by Cassandra append-only message logs.",
      "result": "State your measured outcome (concurrent connections scaled, average delivery latency) using your own numbers."
    }
  },
  "sd6": {
    "rubricGuide": "Key Components: Chunked video upload service, distributed transcode workers (FFmpeg), CDN edge distribution, HLS/DASH manifest generation, metadata RDBMS. Constraints: 500 hours uploaded per minute, petabytes of daily egress. Trade-offs: Upfront multi-resolution transcoding vs on-demand transcoding; edge caching vs origin storage costs.",
    "constraints": [
      "Smooth playback with < 2s startup buffering",
      "Global CDN coverage"
    ],
    "spaceComplexity": "Multi-bitrate chunked object storage (S3/GCS)",
    "starRubric": {
      "situation": "Video buffering spikes during peak hours due to origin server bandwidth saturation.",
      "task": "Implement adaptive bitrate streaming with localized CDN distribution tier.",
      "action": "Describe how you would split uploads into fixed-duration HLS chunks with geo-distributed edge caching rules.",
      "result": "State your measured outcome (rebuffering rate change, edge CDN offload share) using your own numbers."
    }
  },
  "sd7": {
    "rubricGuide": "Key Components: Notification ingestion API, priority queues (critical vs promotional), user preference service, third-party adapters (APNs, FCM, Twilio, SendGrid), deduplication cache. Constraints: 10M notifications/hour. Trade-offs: Rate limiting per user to avoid alert fatigue; synchronous push vs asynchronous queued workers.",
    "constraints": [
      "Transactional alerts delivered < 5s",
      "At-least-once delivery with deduplication"
    ],
    "spaceComplexity": "Deduplication hash window (Redis)",
    "starRubric": {
      "situation": "Marketing campaigns overwhelming transactional OTP and security notification delivery.",
      "task": "Isolate delivery pipelines and enforce user notification frequency caps.",
      "action": "Explain how you would architect dual-priority Kafka queues with Redis idempotency keys and APNs/FCM workers.",
      "result": "State your measured outcome (OTP delivery reliability, delivery latency under load) using your own numbers."
    }
  },
  "sd8": {
    "rubricGuide": "Key Components: Location tracking service, spatial indexing (H3 / S2 / QuadTree), dispatch matching engine, dynamic pricing / surge service, trip state machine. Constraints: 1M active drivers sending GPS every 4 seconds (250k writes/sec). Trade-offs: In-memory spatial index vs PostGIS database; nearest driver match vs batch optimization matching.",
    "constraints": [
      "Driver location update p99 < 50ms",
      "Match dispatch within 3 seconds"
    ],
    "spaceComplexity": "In-memory driver coordinate cell table",
    "starRubric": {
      "situation": "Driver location updates overwhelming database write capacity during peak rush hours.",
      "task": "Build real-time spatial ingestion engine supporting 300k GPS pings per second.",
      "action": "Describe how you would partition geospatial state into Uber H3 hexagonal cells stored in Redis memory clusters.",
      "result": "State your measured outcome (dispatch calculation latency, write backpressure reduction) using your own numbers."
    }
  },
  "sd9": {
    "rubricGuide": "Key Components: Trie data structure with top-k cached suggestions, query collection service, MapReduce frequency aggregator, CDN / browser query cache. Constraints: 5B queries/day, latency budget < 30ms. Trade-offs: Dynamic real-time Trie updates vs periodic batch Trie rebuilds; server-side prefix matching vs client-side caching.",
    "constraints": [
      "Sub-30ms response time globally",
      "Trending query adaptation within 1 hour"
    ],
    "spaceComplexity": "Compressed Trie (Radix Tree) memory footprint",
    "starRubric": {
      "situation": "Keystroke suggestion latency exceeding 100ms, degrading interactive typing feel.",
      "task": "Design distributed autocomplete cache providing instant top-5 search predictions.",
      "action": "Explain how you would build a serialized Trie node cache with precomputed top-k results deployed to edge PoPs.",
      "result": "State your measured outcome (tail autocomplete latency, edge keystroke cache hit rate) using your own numbers."
    }
  },
  "sd10": {
    "rubricGuide": "Key Components: Frontier queue, DNS cache resolver, HTML fetcher, duplicate content detector (SimHash), link extractor, robots.txt politeness engine. Constraints: 1B web pages/month, polite rate limiting per domain. Trade-offs: Breadth-first vs depth-first crawl; distributed URL frontier prioritization vs politeness queues.",
    "constraints": [
      "Strict domain politeness (1 req/sec/host)",
      "De-duplication of 1B+ URLs"
    ],
    "spaceComplexity": "Bloom filter of visited URLs + document repository",
    "starRubric": {
      "situation": "Crawler encountering crawler traps, duplicate mirrors, and rate-limit IP bans.",
      "task": "Architect distributed web crawler enforcing politeness and duplicate document elimination.",
      "action": "Describe how you would implement a two-tier frontier queue (priority and politeness) with 64-bit SimHash deduplication.",
      "result": "State your measured outcome (crawler throughput, IP block incident rate) using your own numbers."
    }
  },
  "sd11": {
    "rubricGuide": "Key Components: Client hashing router, cache nodes, LRU eviction with doubly linked list + hash map, consistent hashing with replication, master-replica sync. Constraints: 10M QPS, sub-millisecond latency. Trade-offs: Cache-aside vs write-through vs write-behind; Memcached multi-threaded model vs Redis single-threaded event loop.",
    "constraints": [
      "p99 read latency < 1ms",
      "High availability with automatic failover"
    ],
    "spaceComplexity": "In-memory RAM allocation",
    "starRubric": {
      "situation": "Primary database under severe connection pressure from repetitive reads.",
      "task": "Deploy distributed in-memory cache cluster with automatic partition rebalancing.",
      "action": "Explain how you would configure a consistent hashing ring with virtual nodes and an LRU eviction policy.",
      "result": "State your measured outcome (cache hit ratio, average read latency) using your own numbers."
    }
  },
  "sd12": {
    "rubricGuide": "Key Components: Payment gateway, idempotency manager, ledger service (double-entry bookkeeping), payment processor integration, reconciliation engine. Constraints: Zero double-charges, exactly-once processing semantics, ACID transaction guarantees. Trade-offs: Two-phase commit (2PC) vs Saga pattern with compensating transactions; synchronous gateway response vs asynchronous settlement.",
    "constraints": [
      "100% financial correctness",
      "Idempotency key enforcement on all charges"
    ],
    "spaceComplexity": "Append-only immutable ledger table",
    "starRubric": {
      "situation": "Network timeouts between payment gateway and third-party acquirers risking duplicate charges.",
      "task": "Architect zero-loss payment pipeline guaranteeing exactly-once transaction processing.",
      "action": "Describe how you would build a distributed idempotency layer with a double-entry ledger and reconciliation cron.",
      "result": "State your measured outcome (processed volume, duplicate-charge rate, audit trail accuracy) using your own numbers."
    }
  },
  "sd13": {
    "rubricGuide": "Key Components: Reverse proxy router, JWT / OAuth2 token validator, distributed rate limiter, circuit breaker, telemetry / request tracing collector. Constraints: 500k RPS, latency overhead < 5ms. Trade-offs: Non-blocking I/O (Netty/Envoy) vs thread-per-request; centralized gateway vs service-mesh sidecar architecture.",
    "constraints": [
      "Overhead latency < 3ms",
      "Zero disruption during upstream microservice deployments"
    ],
    "spaceComplexity": "Token blacklist and rate limit counter cache",
    "starRubric": {
      "situation": "Direct client-to-microservice calls creating security fragmentation and cross-cutting duplication.",
      "task": "Consolidate routing, authentication, and throttling into an enterprise API gateway.",
      "action": "Explain how you would implement an Envoy-based gateway with distributed JWT verification and circuit breakers.",
      "result": "State your measured outcome (service coverage, added routing overhead) using your own numbers."
    }
  },
  "sd14": {
    "rubricGuide": "Key Components: Score ingestion API, Redis Sorted Sets (ZADD, ZREVRANGE), sharded leaderboards for millions of players, background snapshot service. Constraints: 50M users, 100k score updates/sec, instant top-100 and around-me rank retrieval. Trade-offs: Redis Sorted Set memory overhead vs relational database index; single shard vs range-partitioned shards.",
    "constraints": [
      "Rank update latency < 50ms",
      "Rank query latency < 10ms"
    ],
    "spaceComplexity": "In-memory skip list and hash table per shard",
    "starRubric": {
      "situation": "Leaderboard queries locking SQL database during tournament events.",
      "task": "Build real-time ranking engine supporting instantaneous rank updates and pagination.",
      "action": "Describe how you would deploy Redis Sorted Sets with range-partitioned buckets and tier caches.",
      "result": "State your measured outcome (score submission throughput, rank lookup latency) using your own numbers."
    }
  },
  "sd15": {
    "rubricGuide": "Key Components: Search and filter service, inventory management, reservation state machine, locking service (pessimistic vs optimistic), payment coordinator. Constraints: High concurrency on high-demand dates, zero double-bookings. Trade-offs: Pessimistic row-level locking vs distributed Redis lock with TTL vs optimistic locking with version checks.",
    "constraints": [
      "Zero inventory overbooking",
      "Cart reservation hold expires in 10 minutes"
    ],
    "spaceComplexity": "Date-range inventory availability table",
    "starRubric": {
      "situation": "Flash sale events causing race conditions and double-bookings on hotel rooms.",
      "task": "Architect inventory reservation system preventing overbooking under high concurrent load.",
      "action": "Explain how you would implement optimistic concurrency control with time-bounded Redis reservation locks.",
      "result": "State your measured outcome (overbooking prevention rate, concurrent checkout throughput) using your own numbers."
    }
  },
  "oa1": {
    "rubricGuide": "Assessment Scope: 70-minute timed screen. Parse compressed movement strings containing nested repeat brackets (e.g., `3[L2[R]]`). Use a stack tracking multiplier and string fragments. Test edge cases with single-character brackets and multipliers up to 100.",
    "constraints": [
      "1 <= s.length <= 10^5",
      "All brackets are valid and properly matched"
    ],
    "spaceComplexity": "O(nesting_depth)",
    "starRubric": {
      "situation": "Standard 70-minute OA question testing bracket evaluation and simulation.",
      "task": "Decode nested commands without stack overflow or intermediate string allocations.",
      "action": "Use stack-based iterative parsing accumulating segment string builders.",
      "result": "Verify your solution passes visible and hidden edge cases within your target time budget."
    }
  },
  "oa2": {
    "rubricGuide": "Assessment Scope: 70-minute timed screen. Given server boot times and shut-down intervals, find maximum simultaneous operational servers. Coordinate sorting on timestamps with start events (+1) ordered before end events (-1).",
    "constraints": [
      "1 <= intervals.length <= 2 * 10^5",
      "Timestamps fit in 32-bit signed integers"
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Cloud infrastructure capacity assessment problem in technical screen.",
      "task": "Compute peak server concurrency across overlapping active time ranges.",
      "action": "Apply a sweep-line algorithm sorting event points with tie-break handling.",
      "result": "Compare your brute-force baseline against your optimal sweep-line runtime on large inputs."
    }
  },
  "oa3": {
    "rubricGuide": "Assessment Scope: 90-minute timed assessment. Grid traversal with road obstacles and toll weights. Apply Dijkstra's algorithm with priority queue to find least-cost path from warehouse to target fulfillment hub.",
    "constraints": [
      "Grid size up to 1000 x 1000",
      "Weights between 1 and 100"
    ],
    "spaceComplexity": "O(V)",
    "starRubric": {
      "situation": "Logistics routing scenario under timed assessment constraints.",
      "task": "Find minimum toll cost path across 2D grid with variable congestion costs.",
      "action": "Use min-heap Dijkstra tracking visited coordinates and running costs.",
      "result": "State your measured execution time and confirm it stays comfortably under the timeout ceiling."
    }
  },
  "oa4": {
    "rubricGuide": "Assessment Scope: 90-minute timed assessment. Calculate sum of count of unique characters across all substrings of a given string. Instead of evaluating all O(n^2) substrings, compute contribution of each character `s[i]` based on its previous and next occurrence.",
    "constraints": [
      "1 <= s.length <= 10^5",
      "String contains only lowercase English letters"
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Complex combinatorial substring question requiring mathematical transformation.",
      "task": "Eliminate O(n^2) sliding window in favor of linear character contribution math.",
      "action": "Track prev[i] and next[i] positions for each character, adding (i - prev) * (next - i).",
      "result": "Verify linear-time execution on maximum-length test inputs using your own timing."
    }
  },
  "oa5": {
    "rubricGuide": "Assessment Scope: 70-minute timed assessment. Parse financial transaction records `[sender, recipient, amount]`. Count transactions per user (self-transactions count once). Return users whose transaction count >= threshold, sorted numerically.",
    "constraints": [
      "1 <= logs.length <= 10^5",
      "Threshold >= 1"
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "Fraud screening assessment problem focusing on parsing and frequency thresholds.",
      "task": "Aggregate activity counts with proper self-transaction deduplication.",
      "action": "Parse tokens into a hash map, filter by threshold, and apply a custom numeric sort.",
      "result": "Record your completion time and test pass rate across edge cases."
    }
  },
  "oa6": {
    "rubricGuide": "Assessment Scope: 70-minute timed assessment. Evaluate the strength of all substrings where strength equals distinct vowel count. Sum up strengths over all possible contiguous segments using prefix sum aggregation.",
    "constraints": [
      "1 <= password.length <= 10^5"
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Security credential metric calculation under OA assessment time pressure.",
      "task": "Compute vowel presence weight across all substrings in linear time.",
      "action": "Maintain a running total of vowel contribution multipliers across a single scan.",
      "result": "Confirm your linear-time solution avoids time-limit-exceeded failures on large inputs."
    }
  },
  "oa7": {
    "rubricGuide": "Assessment Scope: 70-minute timed assessment. Find number of pairs whose total playback duration in seconds is divisible by 60. Store remainder modulo 60 in frequency map: pairs formed with `(60 - rem) % 60`.",
    "constraints": [
      "1 <= time.length <= 6 * 10^4",
      "1 <= time[i] <= 500"
    ],
    "spaceComplexity": "O(1)",
    "starRubric": {
      "situation": "Media playlist optimization question in technical coding assessment.",
      "task": "Count divisible duration combinations without nested loop quadratic time.",
      "action": "Use a 60-element integer array storing remainder counts for constant-space matching.",
      "result": "State your measured execution time and confirm constant auxiliary memory usage."
    }
  },
  "oa8": {
    "rubricGuide": "Assessment Scope: 70-minute timed assessment. Determine minimum connections required to unify isolated power substation clusters. Union-Find with rank tracking component counts; answer is `numComponents - 1` if sufficient edges exist.",
    "constraints": [
      "1 <= n <= 10^4",
      "0 <= connections.length <= 10^5"
    ],
    "spaceComplexity": "O(V)",
    "starRubric": {
      "situation": "Infrastructure connectivity prompt testing disjoint set data structures.",
      "task": "Validate whether sufficient redundant cables exist to link all power nodes.",
      "action": "Build a Disjoint Set Union (DSU) class with path compression and rank heuristics.",
      "result": "Verify edge cases including disconnected cycles and record your completion time."
    }
  },
  "oa9": {
    "rubricGuide": "Assessment Scope: 90-minute timed assessment. Allocate CPU processes with release times and execution durations to minimize total completion wait time. Min-heap prioritizes available processes by shortest remaining processing time.",
    "constraints": [
      "1 <= processes.length <= 10^5"
    ],
    "spaceComplexity": "O(n)",
    "starRubric": {
      "situation": "OS CPU task scheduling simulation in technical assessment.",
      "task": "Simulate shortest-remaining-time-first scheduler under arrival time constraints.",
      "action": "Sort by arrival time and maintain a priority queue of runnable candidate jobs.",
      "result": "Confirm your implementation passes all memory and time constraint checks on your test suite."
    }
  },
  "oa10": {
    "rubricGuide": "Assessment Scope: 90-minute timed assessment. Group items into connected clusters based on purchase pairing pairs. Find the largest component; if tie, return the component that is lexicographically smallest.",
    "constraints": [
      "1 <= associations.length <= 10^4",
      "Item strings are lowercase alphanumeric"
    ],
    "spaceComplexity": "O(V + E)",
    "starRubric": {
      "situation": "E-commerce recommendation system association group problem.",
      "task": "Identify maximum connected item cluster with tie-breaking lexicographical ordering.",
      "action": "Construct an adjacency list, run BFS traversal, and sort cluster elements.",
      "result": "Verify all strict lexical tie-breaker criteria and record your test suite pass rate."
    }
  }
};

export function getQuestionRubric(id: string): InterviewQuestionRubric | undefined {
  return QUESTION_RUBRICS[id];
}
