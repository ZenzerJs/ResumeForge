import { exampleSource } from "./editor/examples";

// Seed both the editable draft and its frozen demo facts from this same sample.
export const DEMO_RESUME_SOURCE = exampleSource("experience");

export const DEMO_EVIDENCE = [
  {
    id: "demo-sample-evidence-project",
    type: "project",
    title: "Synthetic sample project",
    organization: "Example Lab (fictional)",
    dates: "Example dates",
    verifiedSummary: "Fictional sample content for exploring the Evidence Bank. It is not a real user's experience.",
    tags: ["TypeScript", "PostgreSQL"],
    status: "verified",
    createdAt: "2026-01-01T00:00:00.000Z",
    bullets: [
      {
        id: "demo-sample-bullet-project",
        text: "Built a fictional task board as a sample project using TypeScript.",
        technologies: ["TypeScript"],
        roleAffinity: ["Fullstack"],
        verified: true,
      },
    ],
  },
];

export const DEMO_JOB = {
  id: "demo-sample-job",
  company: "Example Lab (fictional)",
  roleTitle: "Sample Software Engineer",
  rawDescription: "Synthetic sample job description for a fictional Sample Software Engineer role at Example Lab. Required skills: TypeScript and PostgreSQL. Preferred skills: AWS. Domain: product analytics. This fictional role is for exploring the tailoring workflow only.",
  requirements: {
    requiredSkills: ["TypeScript", "PostgreSQL"],
    preferredSkills: ["AWS"],
    domainTerms: ["product analytics"],
    roleTitle: "Sample Software Engineer",
    company: "Example Lab (fictional)",
  },
  status: "SAVED",
};

export interface DemoDiscoverJobFixture {
  id: string;
  externalId: string;
  source: "GREENHOUSE" | "LEVER" | "ASHBY" | "ADZUNA_CA";
  companyName: string;
  title: string;
  location: string;
  workplaceType: "REMOTE" | "HYBRID" | "ON_SITE";
  isCanadianEligible: boolean;
  description: string;
  descriptionHtml: string;
  applyUrl: string;
  daysAgo: number;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  lat: number | null;
  lng: number | null;
  cityNorm: string | null;
  geoRemote: boolean;
  requirements: {
    requiredSkills: string[];
    preferredSkills: string[];
    domainTerms: string[];
  };
}

export const DEMO_DISCOVER_JOBS: DemoDiscoverJobFixture[] = [
  {
    id: "demo-discover-shopify-fullstack",
    externalId: "demo-shopify-1",
    source: "GREENHOUSE",
    companyName: "Shopify",
    title: "Senior Full-Stack Engineer, Commerce Core",
    location: "Toronto, ON (Remote)",
    workplaceType: "REMOTE",
    isCanadianEligible: true,
    description:
      "Build high-throughput checkout and merchant APIs serving millions of stores. Required skills: TypeScript, React, PostgreSQL, GraphQL. Preferred skills: Ruby, Kubernetes, Redis. Domain: e-commerce, distributed systems.",
    descriptionHtml:
      "<p>Build high-throughput checkout and merchant APIs serving millions of stores.</p><ul><li>Required: TypeScript, React, PostgreSQL, GraphQL</li><li>Preferred: Ruby, Kubernetes, Redis</li></ul>",
    applyUrl: "https://www.shopify.com/careers",
    daysAgo: 1,
    salaryMin: 155000,
    salaryMax: 195000,
    salaryCurrency: "CAD",
    lat: 43.6532,
    lng: -79.3832,
    cityNorm: "toronto",
    geoRemote: true,
    requirements: {
      requiredSkills: ["TypeScript", "React", "PostgreSQL", "GraphQL"],
      preferredSkills: ["Ruby", "Kubernetes", "Redis"],
      domainTerms: ["e-commerce", "distributed systems"],
    },
  },
  {
    id: "demo-discover-stripe-backend",
    externalId: "demo-stripe-1",
    source: "GREENHOUSE",
    companyName: "Stripe",
    title: "Software Engineer, Payments Infrastructure",
    location: "Toronto, ON",
    workplaceType: "HYBRID",
    isCanadianEligible: true,
    description:
      "Design fault-tolerant payment ledger services with strict idempotency guarantees. Required skills: Go, PostgreSQL, AWS, Distributed Systems. Preferred skills: TypeScript, Kafka, Terraform. Domain: fintech, payments.",
    descriptionHtml:
      "<p>Design fault-tolerant payment ledger services with strict idempotency guarantees.</p><ul><li>Required: Go, PostgreSQL, AWS, Distributed Systems</li><li>Preferred: TypeScript, Kafka, Terraform</li></ul>",
    applyUrl: "https://stripe.com/jobs",
    daysAgo: 2,
    salaryMin: 165000,
    salaryMax: 215000,
    salaryCurrency: "CAD",
    lat: 43.6532,
    lng: -79.3832,
    cityNorm: "toronto",
    geoRemote: false,
    requirements: {
      requiredSkills: ["Go", "PostgreSQL", "AWS", "Distributed Systems"],
      preferredSkills: ["TypeScript", "Kafka", "Terraform"],
      domainTerms: ["fintech", "payments"],
    },
  },
  {
    id: "demo-discover-wealthsimple-platform",
    externalId: "demo-wealthsimple-1",
    source: "LEVER",
    companyName: "Wealthsimple",
    title: "Staff Software Engineer, Core Investing",
    location: "Toronto, ON",
    workplaceType: "HYBRID",
    isCanadianEligible: true,
    description:
      "Lead architecture for real-time portfolio execution and market data pipelines. Required skills: TypeScript, Node.js, PostgreSQL, AWS. Preferred skills: Python, Kafka, Docker. Domain: wealth management, trading.",
    descriptionHtml:
      "<p>Lead architecture for real-time portfolio execution and market data pipelines.</p><ul><li>Required: TypeScript, Node.js, PostgreSQL, AWS</li><li>Preferred: Python, Kafka, Docker</li></ul>",
    applyUrl: "https://www.wealthsimple.com/en-ca/careers",
    daysAgo: 2,
    salaryMin: 160000,
    salaryMax: 200000,
    salaryCurrency: "CAD",
    lat: 43.6532,
    lng: -79.3832,
    cityNorm: "toronto",
    geoRemote: false,
    requirements: {
      requiredSkills: ["TypeScript", "Node.js", "PostgreSQL", "AWS"],
      preferredSkills: ["Python", "Kafka", "Docker"],
      domainTerms: ["wealth management", "trading"],
    },
  },
  {
    id: "demo-discover-cohere-ml-infra",
    externalId: "demo-cohere-1",
    source: "ASHBY",
    companyName: "Cohere",
    title: "Software Engineer, Inference Platform",
    location: "Toronto, ON",
    workplaceType: "HYBRID",
    isCanadianEligible: true,
    description:
      "Optimize low-latency serving infrastructure for enterprise language models. Required skills: Python, Go, Kubernetes, Docker. Preferred skills: C++, CUDA, Prometheus. Domain: machine learning, inference.",
    descriptionHtml:
      "<p>Optimize low-latency serving infrastructure for enterprise language models.</p><ul><li>Required: Python, Go, Kubernetes, Docker</li><li>Preferred: C++, CUDA, Prometheus</li></ul>",
    applyUrl: "https://cohere.com/careers",
    daysAgo: 3,
    salaryMin: 150000,
    salaryMax: 190000,
    salaryCurrency: "CAD",
    lat: 43.6532,
    lng: -79.3832,
    cityNorm: "toronto",
    geoRemote: false,
    requirements: {
      requiredSkills: ["Python", "Go", "Kubernetes", "Docker"],
      preferredSkills: ["C++", "CUDA", "Prometheus"],
      domainTerms: ["machine learning", "inference"],
    },
  },
  {
    id: "demo-discover-tailscale-systems",
    externalId: "demo-tailscale-1",
    source: "GREENHOUSE",
    companyName: "Tailscale",
    title: "Senior Systems Engineer, Control Plane",
    location: "Remote, Canada",
    workplaceType: "REMOTE",
    isCanadianEligible: true,
    description:
      "Scale encrypted mesh networking control plane and coordination servers. Required skills: Go, Linux, Networking, SQL. Preferred skills: TypeScript, WireGuard, AWS. Domain: security, networking.",
    descriptionHtml:
      "<p>Scale encrypted mesh networking control plane and coordination servers.</p><ul><li>Required: Go, Linux, Networking, SQL</li><li>Preferred: TypeScript, WireGuard, AWS</li></ul>",
    applyUrl: "https://tailscale.com/careers",
    daysAgo: 4,
    salaryMin: 170000,
    salaryMax: 210000,
    salaryCurrency: "CAD",
    lat: 43.6532,
    lng: -79.3832,
    cityNorm: "toronto",
    geoRemote: true,
    requirements: {
      requiredSkills: ["Go", "Linux", "Networking", "SQL"],
      preferredSkills: ["TypeScript", "WireGuard", "AWS"],
      domainTerms: ["security", "networking"],
    },
  },
  {
    id: "demo-discover-vercel-dx",
    externalId: "demo-vercel-1",
    source: "GREENHOUSE",
    companyName: "Vercel",
    title: "Senior Frontend Engineer, Next.js DX",
    location: "Remote, Canada",
    workplaceType: "REMOTE",
    isCanadianEligible: true,
    description:
      "Build developer tooling, build diagnostics, and edge preview workflows. Required skills: TypeScript, React, Next.js, CSS. Preferred skills: Rust, WebAssembly, Node.js. Domain: developer tools, edge compute.",
    descriptionHtml:
      "<p>Build developer tooling, build diagnostics, and edge preview workflows.</p><ul><li>Required: TypeScript, React, Next.js, CSS</li><li>Preferred: Rust, WebAssembly, Node.js</li></ul>",
    applyUrl: "https://vercel.com/careers",
    daysAgo: 5,
    salaryMin: 165000,
    salaryMax: 205000,
    salaryCurrency: "CAD",
    lat: 45.5017,
    lng: -73.5673,
    cityNorm: "montreal",
    geoRemote: true,
    requirements: {
      requiredSkills: ["TypeScript", "React", "Next.js", "CSS"],
      preferredSkills: ["Rust", "WebAssembly", "Node.js"],
      domainTerms: ["developer tools", "edge compute"],
    },
  },
  {
    id: "demo-discover-datadog-observability",
    externalId: "demo-datadog-1",
    source: "GREENHOUSE",
    companyName: "Datadog",
    title: "Software Engineer, Distributed Tracing",
    location: "Vancouver, BC",
    workplaceType: "HYBRID",
    isCanadianEligible: true,
    description:
      "Build real-time ingestion and query pipelines for petabyte-scale APM traces. Required skills: Go, Python, PostgreSQL, Kubernetes. Preferred skills: Rust, Kafka, ClickHouse. Domain: observability, cloud infrastructure.",
    descriptionHtml:
      "<p>Build real-time ingestion and query pipelines for petabyte-scale APM traces.</p><ul><li>Required: Go, Python, PostgreSQL, Kubernetes</li><li>Preferred: Rust, Kafka, ClickHouse</li></ul>",
    applyUrl: "https://careers.datadoghq.com",
    daysAgo: 6,
    salaryMin: 140000,
    salaryMax: 180000,
    salaryCurrency: "CAD",
    lat: 49.2827,
    lng: -123.1207,
    cityNorm: "vancouver",
    geoRemote: false,
    requirements: {
      requiredSkills: ["Go", "Python", "PostgreSQL", "Kubernetes"],
      preferredSkills: ["Rust", "Kafka", "ClickHouse"],
      domainTerms: ["observability", "cloud infrastructure"],
    },
  },
  {
    id: "demo-discover-cloudflare-edge",
    externalId: "demo-cloudflare-1",
    source: "GREENHOUSE",
    companyName: "Cloudflare",
    title: "Systems Engineer, Workers Runtime",
    location: "Waterloo, ON",
    workplaceType: "ON_SITE",
    isCanadianEligible: true,
    description:
      "Develop isolate sandboxing and edge HTTP routing for global Workers traffic. Required skills: Rust, C++, Linux, Networking. Preferred skills: TypeScript, WebAssembly, Go. Domain: edge runtime, security.",
    descriptionHtml:
      "<p>Develop isolate sandboxing and edge HTTP routing for global Workers traffic.</p><ul><li>Required: Rust, C++, Linux, Networking</li><li>Preferred: TypeScript, WebAssembly, Go</li></ul>",
    applyUrl: "https://www.cloudflare.com/careers",
    daysAgo: 7,
    salaryMin: 145000,
    salaryMax: 185000,
    salaryCurrency: "CAD",
    lat: 43.4643,
    lng: -80.5204,
    cityNorm: "waterloo",
    geoRemote: false,
    requirements: {
      requiredSkills: ["Rust", "C++", "Linux", "Networking"],
      preferredSkills: ["TypeScript", "WebAssembly", "Go"],
      domainTerms: ["edge runtime", "security"],
    },
  },
];
