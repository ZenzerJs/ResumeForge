import type { CompanyLogo, InterviewQuestion } from "../schema/interviewPrep";

export type InterviewQuestionSummary = Pick<
  InterviewQuestion,
  | "id"
  | "title"
  | "track"
  | "category"
  | "difficulty"
  | "companyTags"
  | "sourceSet"
  | "timeComplexity"
>;

export const NEETCODE_150_INDEX: InterviewQuestionSummary[] = [
  {
    "id": "nc1",
    "title": "Two Sum",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Easy",
    "companyTags": [
      "amazon",
      "google",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc2",
    "title": "Valid Anagram",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Easy",
    "companyTags": [
      "uber",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc3",
    "title": "Contains Duplicate",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Easy",
    "companyTags": [
      "microsoft",
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc4",
    "title": "Group Anagrams",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * k)"
  },
  {
    "id": "nc5",
    "title": "Top K Frequent Elements",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc6",
    "title": "Product of Array Except Self",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "apple",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc7",
    "title": "Valid Sudoku",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(1)"
  },
  {
    "id": "nc8",
    "title": "Encode and Decode Strings",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc9",
    "title": "Longest Consecutive Sequence",
    "track": "algorithms",
    "category": "Arrays & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "stripe"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc10",
    "title": "Valid Palindrome",
    "track": "algorithms",
    "category": "Two Pointers",
    "difficulty": "Easy",
    "companyTags": [
      "meta",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc11",
    "title": "Two Sum II Input Array Is Sorted",
    "track": "algorithms",
    "category": "Two Pointers",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc12",
    "title": "3Sum",
    "track": "algorithms",
    "category": "Two Pointers",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2)"
  },
  {
    "id": "nc13",
    "title": "Container With Most Water",
    "track": "algorithms",
    "category": "Two Pointers",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc14",
    "title": "Trapping Rain Water",
    "track": "algorithms",
    "category": "Two Pointers",
    "difficulty": "Hard",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc15",
    "title": "Best Time to Buy and Sell Stock",
    "track": "algorithms",
    "category": "Sliding Window",
    "difficulty": "Easy",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc16",
    "title": "Longest Substring Without Repeating Characters",
    "track": "algorithms",
    "category": "Sliding Window",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc17",
    "title": "Longest Repeating Character Replacement",
    "track": "algorithms",
    "category": "Sliding Window",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc18",
    "title": "Permutation in String",
    "track": "algorithms",
    "category": "Sliding Window",
    "difficulty": "Medium",
    "companyTags": [
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc19",
    "title": "Minimum Window Substring",
    "track": "algorithms",
    "category": "Sliding Window",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc20",
    "title": "Sliding Window Maximum",
    "track": "algorithms",
    "category": "Sliding Window",
    "difficulty": "Hard",
    "companyTags": [
      "google",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc21",
    "title": "Valid Parentheses",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Easy",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc22",
    "title": "Min Stack",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(1)"
  },
  {
    "id": "nc23",
    "title": "Evaluate Reverse Polish Notation",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc24",
    "title": "Generate Parentheses",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Medium",
    "companyTags": [
      "microsoft",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(4^n / sqrt(n))"
  },
  {
    "id": "nc25",
    "title": "Daily Temperatures",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc26",
    "title": "Car Fleet",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc27",
    "title": "Largest Rectangle in Histogram",
    "track": "algorithms",
    "category": "Stack",
    "difficulty": "Hard",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc28",
    "title": "Binary Search",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Easy",
    "companyTags": [
      "apple",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc29",
    "title": "Search a 2D Matrix",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log(m*n))"
  },
  {
    "id": "nc30",
    "title": "Koko Eating Bananas",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log m)"
  },
  {
    "id": "nc31",
    "title": "Find Minimum in Rotated Sorted Array",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc32",
    "title": "Search in Rotated Sorted Array",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc33",
    "title": "Time Based Key-Value Store",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Medium",
    "companyTags": [
      "stripe",
      "netflix"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc34",
    "title": "Median of Two Sorted Arrays",
    "track": "algorithms",
    "category": "Binary Search",
    "difficulty": "Hard",
    "companyTags": [
      "google",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log(min(m,n)))"
  },
  {
    "id": "nc35",
    "title": "Reverse Linked List",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Easy",
    "companyTags": [
      "amazon",
      "google",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc36",
    "title": "Merge Two Sorted Lists",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Easy",
    "companyTags": [
      "amazon",
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n + m)"
  },
  {
    "id": "nc37",
    "title": "Reorder List",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc38",
    "title": "Remove Nth Node From End of List",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc39",
    "title": "Copy List with Random Pointer",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc40",
    "title": "Add Two Numbers",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(max(n,m))"
  },
  {
    "id": "nc41",
    "title": "Linked List Cycle",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Easy",
    "companyTags": [
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc42",
    "title": "Find the Duplicate Number",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc43",
    "title": "LRU Cache",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(1)"
  },
  {
    "id": "nc44",
    "title": "Merge k Sorted Lists",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log k)"
  },
  {
    "id": "nc45",
    "title": "Reverse Nodes in k-Group",
    "track": "algorithms",
    "category": "Linked List",
    "difficulty": "Hard",
    "companyTags": [
      "google",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc46",
    "title": "Invert Binary Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Easy",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc47",
    "title": "Maximum Depth of Binary Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc48",
    "title": "Diameter of Binary Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Easy",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc49",
    "title": "Balanced Binary Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Easy",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc50",
    "title": "Same Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc51",
    "title": "Subtree of Another Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * m)"
  },
  {
    "id": "nc52",
    "title": "Lowest Common Ancestor of a Binary Search Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(h)"
  },
  {
    "id": "nc53",
    "title": "Binary Tree Level Order Traversal",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc54",
    "title": "Binary Tree Right Side View",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc55",
    "title": "Count Good Nodes in Binary Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc56",
    "title": "Validate Binary Search Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc57",
    "title": "Kth Smallest Element in a BST",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(h + k)"
  },
  {
    "id": "nc58",
    "title": "Construct Binary Tree from Preorder and Inorder Traversal",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc59",
    "title": "Binary Tree Maximum Path Sum",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc60",
    "title": "Serialize and Deserialize Binary Tree",
    "track": "algorithms",
    "category": "Trees",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc61",
    "title": "Implement Trie Prefix Tree",
    "track": "algorithms",
    "category": "Tries",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m)"
  },
  {
    "id": "nc62",
    "title": "Design Add and Search Words Data Structure",
    "track": "algorithms",
    "category": "Tries",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m)"
  },
  {
    "id": "nc63",
    "title": "Word Search II",
    "track": "algorithms",
    "category": "Tries",
    "difficulty": "Hard",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n * 4^l)"
  },
  {
    "id": "nc64",
    "title": "Kth Largest Element in a Stream",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log k)"
  },
  {
    "id": "nc65",
    "title": "Last Stone Weight",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc66",
    "title": "K Closest Points to Origin",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log k)"
  },
  {
    "id": "nc67",
    "title": "Kth Largest Element in an Array",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc68",
    "title": "Task Scheduler",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc69",
    "title": "Design Twitter",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Medium",
    "companyTags": [
      "twitter",
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(k log f)"
  },
  {
    "id": "nc70",
    "title": "Find Median from Data Stream",
    "track": "algorithms",
    "category": "Heap / Priority Queue",
    "difficulty": "Hard",
    "companyTags": [
      "google",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc71",
    "title": "Subsets",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(2^n)"
  },
  {
    "id": "nc72",
    "title": "Combination Sum",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "airbnb",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(2^t)"
  },
  {
    "id": "nc73",
    "title": "Permutations",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "microsoft",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n!)"
  },
  {
    "id": "nc74",
    "title": "Subsets II",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(2^n)"
  },
  {
    "id": "nc75",
    "title": "Combination Sum II",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(2^n)"
  },
  {
    "id": "nc76",
    "title": "Word Search",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * m * 4^l)"
  },
  {
    "id": "nc77",
    "title": "Palindrome Partitioning",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * 2^n)"
  },
  {
    "id": "nc78",
    "title": "Letter Combinations of a Phone Number",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Medium",
    "companyTags": [
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(4^n)"
  },
  {
    "id": "nc79",
    "title": "N-Queens",
    "track": "algorithms",
    "category": "Backtracking",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n!)"
  },
  {
    "id": "nc80",
    "title": "Number of Islands",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc81",
    "title": "Max Area of Island",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc82",
    "title": "Clone Graph",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(v + e)"
  },
  {
    "id": "nc83",
    "title": "Walls and Gates",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc84",
    "title": "Rotting Oranges",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc85",
    "title": "Pacific Atlantic Water Flow",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc86",
    "title": "Surrounded Regions",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc87",
    "title": "Course Schedule",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(v + e)"
  },
  {
    "id": "nc88",
    "title": "Course Schedule II",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(v + e)"
  },
  {
    "id": "nc89",
    "title": "Graph Valid Tree",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(v + e)"
  },
  {
    "id": "nc90",
    "title": "Number of Connected Components in an Undirected Graph",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(v + e)"
  },
  {
    "id": "nc91",
    "title": "Redundant Connection",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc92",
    "title": "Word Ladder",
    "track": "algorithms",
    "category": "Graphs",
    "difficulty": "Hard",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m^2 * n)"
  },
  {
    "id": "nc93",
    "title": "Reconstruct Itinerary",
    "track": "algorithms",
    "category": "Advanced Graphs",
    "difficulty": "Hard",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(e log e)"
  },
  {
    "id": "nc94",
    "title": "Min Cost to Connect All Points",
    "track": "algorithms",
    "category": "Advanced Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2 log n)"
  },
  {
    "id": "nc95",
    "title": "Network Delay Time",
    "track": "algorithms",
    "category": "Advanced Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(e log v)"
  },
  {
    "id": "nc96",
    "title": "Swim in Rising Water",
    "track": "algorithms",
    "category": "Advanced Graphs",
    "difficulty": "Hard",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2 log n)"
  },
  {
    "id": "nc97",
    "title": "Alien Dictionary",
    "track": "algorithms",
    "category": "Advanced Graphs",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "airbnb"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(c)"
  },
  {
    "id": "nc98",
    "title": "Cheapest Flights Within K Stops",
    "track": "algorithms",
    "category": "Advanced Graphs",
    "difficulty": "Medium",
    "companyTags": [
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(k * e)"
  },
  {
    "id": "nc99",
    "title": "Climbing Stairs",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Easy",
    "companyTags": [
      "google",
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc100",
    "title": "Min Cost Climbing Stairs",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc101",
    "title": "House Robber",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "airbnb"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc102",
    "title": "House Robber II",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc103",
    "title": "Longest Palindromic Substring",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2)"
  },
  {
    "id": "nc104",
    "title": "Palindromic Substrings",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2)"
  },
  {
    "id": "nc105",
    "title": "Decode Ways",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "uber"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc106",
    "title": "Coin Change",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(amount * n)"
  },
  {
    "id": "nc107",
    "title": "Maximum Product Subarray",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc108",
    "title": "Word Break",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2 * k)"
  },
  {
    "id": "nc109",
    "title": "Longest Increasing Subsequence",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc110",
    "title": "Partition Equal Subset Sum",
    "track": "algorithms",
    "category": "1-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * target)"
  },
  {
    "id": "nc111",
    "title": "Unique Paths",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc112",
    "title": "Longest Common Subsequence",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc113",
    "title": "Best Time to Buy and Sell Stock with Cooldown",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc114",
    "title": "Coin Change II",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * amount)"
  },
  {
    "id": "nc115",
    "title": "Target Sum",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * sum)"
  },
  {
    "id": "nc116",
    "title": "Interleaving String",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc117",
    "title": "Longest Increasing Path in a Matrix",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Hard",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc118",
    "title": "Distinct Subsequences",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Hard",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc119",
    "title": "Edit Distance",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc120",
    "title": "Burst Balloons",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Hard",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^3)"
  },
  {
    "id": "nc121",
    "title": "Regular Expression Matching",
    "track": "algorithms",
    "category": "2-D DP",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc122",
    "title": "Maximum Subarray",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc123",
    "title": "Jump Game",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc124",
    "title": "Jump Game II",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc125",
    "title": "Gas Station",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc126",
    "title": "Hand of Straights",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc127",
    "title": "Merge Triplets to Form Target Triplet",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc128",
    "title": "Partition Labels",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc129",
    "title": "Valid Parenthesis String",
    "track": "algorithms",
    "category": "Greedy",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc130",
    "title": "Insert Interval",
    "track": "algorithms",
    "category": "Intervals",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc131",
    "title": "Merge Intervals",
    "track": "algorithms",
    "category": "Intervals",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc132",
    "title": "Non-overlapping Intervals",
    "track": "algorithms",
    "category": "Intervals",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc133",
    "title": "Meeting Rooms",
    "track": "algorithms",
    "category": "Intervals",
    "difficulty": "Easy",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc134",
    "title": "Meeting Rooms II",
    "track": "algorithms",
    "category": "Intervals",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "nc135",
    "title": "Minimum Interval to Include Each Query",
    "track": "algorithms",
    "category": "Intervals",
    "difficulty": "Hard",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n log n + q log q)"
  },
  {
    "id": "nc136",
    "title": "Rotate Image",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n^2)"
  },
  {
    "id": "nc137",
    "title": "Spiral Matrix",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Medium",
    "companyTags": [
      "microsoft",
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc138",
    "title": "Set Matrix Zeroes",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Medium",
    "companyTags": [
      "meta",
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(m * n)"
  },
  {
    "id": "nc139",
    "title": "Happy Number",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Easy",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc140",
    "title": "Plus One",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Easy",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc141",
    "title": "Pow(x, n)",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log n)"
  },
  {
    "id": "nc142",
    "title": "Multiply Strings",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n * m)"
  },
  {
    "id": "nc143",
    "title": "Detect Squares",
    "track": "algorithms",
    "category": "Math & Geometry",
    "difficulty": "Medium",
    "companyTags": [
      "google"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc144",
    "title": "Single Number",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc145",
    "title": "Number of 1 Bits",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Easy",
    "companyTags": [
      "microsoft"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(1)"
  },
  {
    "id": "nc146",
    "title": "Counting Bits",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc147",
    "title": "Reverse Bits",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Easy",
    "companyTags": [
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(1)"
  },
  {
    "id": "nc148",
    "title": "Missing Number",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Easy",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(n)"
  },
  {
    "id": "nc149",
    "title": "Sum of Two Integers",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Medium",
    "companyTags": [
      "meta"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(1)"
  },
  {
    "id": "nc150",
    "title": "Reverse Integer",
    "track": "algorithms",
    "category": "Bit Manipulation",
    "difficulty": "Medium",
    "companyTags": [
      "apple"
    ],
    "sourceSet": "NeetCode 150",
    "timeComplexity": "O(log x)"
  }
];

export const SYSTEM_DESIGN_INDEX: InterviewQuestionSummary[] = [
  {
    "id": "sd1",
    "title": "Design a URL Shortener",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta",
      "microsoft"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) lookup"
  },
  {
    "id": "sd2",
    "title": "Design Twitter / X News Feed",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "uber",
      "google"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(log k) timeline fetch"
  },
  {
    "id": "sd3",
    "title": "Design a Distributed Rate Limiter",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "stripe",
      "amazon",
      "uber"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) Redis eval"
  },
  {
    "id": "sd4",
    "title": "Design a Distributed Key-Value Store",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) memory lookup + O(log n) SSTable search"
  },
  {
    "id": "sd5",
    "title": "Design a Scalable Chat Service",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "meta",
      "microsoft",
      "slack"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) socket dispatch"
  },
  {
    "id": "sd6",
    "title": "Design YouTube / Video Streaming Platform",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "google",
      "netflix"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) CDN hit"
  },
  {
    "id": "sd7",
    "title": "Design a Notification System",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "uber",
      "amazon",
      "apple"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) queue push"
  },
  {
    "id": "sd8",
    "title": "Design Uber / Ride Sharing Dispatch Engine",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "uber"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(k) spatial range query"
  },
  {
    "id": "sd9",
    "title": "Design Google Search Autocomplete",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "google",
      "microsoft"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(prefix_length + k) lookup"
  },
  {
    "id": "sd10",
    "title": "Design a Distributed Web Crawler",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "google"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) hash check"
  },
  {
    "id": "sd11",
    "title": "Design a Distributed Cache",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta",
      "google"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) read/write"
  },
  {
    "id": "sd12",
    "title": "Design a Payment Processing System",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "stripe",
      "amazon"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) lookup with atomic transactional lock"
  },
  {
    "id": "sd13",
    "title": "Design an API Gateway",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "netflix",
      "amazon"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) route match"
  },
  {
    "id": "sd14",
    "title": "Design a Real-Time Gaming Leaderboard",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(log n) update and rank query"
  },
  {
    "id": "sd15",
    "title": "Design a Hotel Booking System",
    "track": "system_design",
    "category": "System Design",
    "difficulty": "Hard",
    "companyTags": [
      "airbnb",
      "google"
    ],
    "sourceSet": "System Design",
    "timeComplexity": "O(1) inventory check and lock"
  }
];

export const OA_PROBLEMS_INDEX: InterviewQuestionSummary[] = [
  {
    "id": "oa1",
    "title": "Robot Path Decoding",
    "track": "oa_screening",
    "category": "String Manipulation",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(output_length)"
  },
  {
    "id": "oa2",
    "title": "Max Servers Running Concurrently",
    "track": "oa_screening",
    "category": "Arrays & Intervals",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "oa3",
    "title": "Optimal Delivery Route Dispatch",
    "track": "oa_screening",
    "category": "Graphs & Shortest Path",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "uber"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(V log V + E)"
  },
  {
    "id": "oa4",
    "title": "Unique Substring Diversity Calculator",
    "track": "oa_screening",
    "category": "Sliding Window & Hashing",
    "difficulty": "Hard",
    "companyTags": [
      "amazon",
      "meta"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(n)"
  },
  {
    "id": "oa5",
    "title": "Suspicious Transaction Log Identifier",
    "track": "oa_screening",
    "category": "Sorting & Hashing",
    "difficulty": "Easy",
    "companyTags": [
      "amazon",
      "stripe"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "oa6",
    "title": "Password Strength Factor Evaluator",
    "track": "oa_screening",
    "category": "Dynamic Programming",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "microsoft"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(n)"
  },
  {
    "id": "oa7",
    "title": "Song Pair Duration Divisibility",
    "track": "oa_screening",
    "category": "Math & Hashing",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "apple"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(n)"
  },
  {
    "id": "oa8",
    "title": "Grid Power Component Connectivity",
    "track": "oa_screening",
    "category": "Union-Find & Graphs",
    "difficulty": "Easy",
    "companyTags": [
      "amazon",
      "databricks"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(V + E * alpha(V))"
  },
  {
    "id": "oa9",
    "title": "Process Scheduling Priority Queue",
    "track": "oa_screening",
    "category": "Greedy & Heaps",
    "difficulty": "Medium",
    "companyTags": [
      "amazon",
      "google"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(n log n)"
  },
  {
    "id": "oa10",
    "title": "Frequently Co-Purchased Item Associations",
    "track": "oa_screening",
    "category": "Graphs & Connected Components",
    "difficulty": "Medium",
    "companyTags": [
      "amazon"
    ],
    "sourceSet": "OA Screening",
    "timeComplexity": "O(V log V + E)"
  }
];

export const ALL_QUESTION_SUMMARIES: InterviewQuestionSummary[] = [
  ...NEETCODE_150_INDEX,
  ...SYSTEM_DESIGN_INDEX,
  ...OA_PROBLEMS_INDEX,
];

export const COMPANY_LOGOS: CompanyLogo[] = [
  {
    "slug": "google",
    "name": "Google",
    "logoPath": "/logos/google.svg"
  },
  {
    "slug": "meta",
    "name": "Meta",
    "logoPath": "/logos/meta.svg"
  },
  {
    "slug": "amazon",
    "name": "Amazon",
    "logoPath": "/logos/amazon.svg"
  },
  {
    "slug": "apple",
    "name": "Apple",
    "logoPath": "/logos/apple.svg"
  },
  {
    "slug": "netflix",
    "name": "Netflix",
    "logoPath": "/logos/netflix.svg"
  },
  {
    "slug": "openai",
    "name": "OpenAI",
    "logoPath": "/logos/openai.svg"
  },
  {
    "slug": "microsoft",
    "name": "Microsoft",
    "logoPath": "/logos/microsoft.svg"
  },
  {
    "slug": "uber",
    "name": "Uber",
    "logoPath": "/logos/uber.svg"
  },
  {
    "slug": "stripe",
    "name": "Stripe",
    "logoPath": "/logos/stripe.svg"
  },
  {
    "slug": "databricks",
    "name": "Databricks",
    "logoPath": "/logos/databricks.svg"
  }
];
