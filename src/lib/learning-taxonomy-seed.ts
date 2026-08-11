/**
 * BQ Sqwad Learning — global seed taxonomy (client-safe DATA ONLY).
 *
 * Compact seed of the global catalogue: DOMAIN -> FIELD -> SUBJECT. Full
 * subject records (ids, tiers, prerequisites, careers, related subjects) are
 * DERIVED from this seed in `learning-taxonomy.ts`, so thousands of subject
 * areas ship without thousands of hand-written objects, and millions more can
 * be added later through the admin/content backend without touching code.
 *
 * Deeper levels (COURSE / MODULE / TOPIC / SUBTOPIC / LESSON) are NOT seeded
 * here on purpose — they are generated or authored per learner and stored in
 * the backend, which is what keeps the architecture scalable.
 */

export type SeedField = {
  name: string;
  /** Educational importance tier 1-5 (see IMPORTANCE_TIERS). */
  tier: 1 | 2 | 3 | 4 | 5;
  /** Minimum access tier required (subject-level overrides are possible). */
  access: "free" | "standard" | "premium" | "pro" | "ultimate";
  careers: string[];
  /** Ordered simplest -> hardest; ordering drives the prerequisite engine. */
  subjects: string[];
};

export type SeedDomain = {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  fields: SeedField[];
};

export const SEED_DOMAINS: SeedDomain[] = [
  {
    id: "foundations",
    name: "Core Foundations",
    icon: "🧱",
    blurb: "The literacy, numeracy and thinking skills every other subject builds on.",
    fields: [
      {
        name: "Mathematics",
        tier: 1,
        access: "free",
        careers: ["Data Analyst", "Actuary", "Engineer", "Teacher", "Quantitative Researcher"],
        subjects: [
          "Numbers and Counting", "Arithmetic", "Fractions and Decimals", "Ratio and Proportion",
          "Percentages", "Algebra Basics", "Linear Equations", "Quadratic Equations", "Functions and Graphs",
          "Geometry", "Trigonometry", "Coordinate Geometry", "Sequences and Series", "Sets and Logic",
          "Probability", "Statistics", "Differential Calculus", "Integral Calculus", "Vectors and Matrices",
          "Number Theory", "Discrete Mathematics", "Mathematical Proof", "Linear Algebra", "Differential Equations",
          "Real Analysis", "Abstract Algebra", "Topology", "Numerical Methods",
        ],
      },
      {
        name: "English and Language Arts",
        tier: 1,
        access: "free",
        careers: ["Writer", "Editor", "Teacher", "Communications Officer", "Journalist"],
        subjects: [
          "Phonics", "Reading Comprehension", "Vocabulary Building", "Spelling", "Grammar",
          "Punctuation", "Sentence Structure", "Paragraph Writing", "Essay Writing", "Creative Writing",
          "Summary Writing", "Comprehension Strategies", "Formal and Informal Register", "Report Writing",
          "Academic Writing", "Persuasive Writing", "Literary Analysis", "Oral English and Pronunciation",
        ],
      },
      {
        name: "Critical Thinking and Reasoning",
        tier: 1,
        access: "free",
        careers: ["Analyst", "Researcher", "Consultant", "Lawyer", "Strategist"],
        subjects: [
          "Logical Reasoning", "Deductive Reasoning", "Inductive Reasoning", "Argument Analysis",
          "Identifying Bias", "Fallacies", "Evidence Evaluation", "Problem Solving Frameworks",
          "Decision Making", "Systems Thinking", "Scientific Reasoning", "Media Literacy",
        ],
      },
      {
        name: "Digital Literacy",
        tier: 1,
        access: "free",
        careers: ["IT Support", "Administrator", "Digital Assistant", "Office Manager"],
        subjects: [
          "Using a Computer", "Files and Folders", "Word Processing", "Spreadsheets Basics",
          "Presentations", "Internet Safety", "Email and Communication", "Online Research",
          "Password and Account Security", "Cloud Storage", "Collaboration Tools", "AI Tools for Everyday Work",
        ],
      },
      {
        name: "Financial Literacy",
        tier: 1,
        access: "free",
        careers: ["Personal Finance Coach", "Bookkeeper", "Small Business Owner"],
        subjects: [
          "Money Basics", "Budgeting", "Saving", "Banking Basics", "Debt and Credit",
          "Interest and Compounding", "Insurance Basics", "Taxes for Individuals", "Investing Basics",
          "Retirement Planning", "Financial Scams and Fraud", "Personal Financial Planning",
        ],
      },
      {
        name: "Communication Skills",
        tier: 1,
        access: "free",
        careers: ["Sales Executive", "Manager", "Trainer", "Customer Success Lead"],
        subjects: [
          "Active Listening", "Public Speaking", "Presentation Skills", "Interpersonal Communication",
          "Business Communication", "Negotiation Basics", "Conflict Resolution", "Storytelling",
          "Cross-Cultural Communication", "Written Communication",
        ],
      },
    ],
  },
  {
    id: "technology",
    name: "Technology and Computing",
    icon: "💻",
    blurb: "Software, data, AI, security and the systems that run the modern world.",
    fields: [
      {
        name: "Computer Science",
        tier: 2,
        access: "free",
        careers: ["Software Engineer", "Systems Architect", "Research Engineer"],
        subjects: [
          "How Computers Work", "Binary and Number Systems", "Programming Fundamentals", "Control Flow",
          "Functions and Modularity", "Data Structures", "Arrays and Lists", "Stacks and Queues",
          "Trees and Graphs", "Hash Tables", "Algorithms", "Sorting Algorithms", "Searching Algorithms",
          "Recursion", "Complexity Analysis", "Dynamic Programming", "Operating Systems", "Computer Architecture",
          "Compilers", "Concurrency and Parallelism", "Distributed Systems", "Theory of Computation",
        ],
      },
      {
        name: "Software Engineering",
        tier: 3,
        access: "standard",
        careers: ["Software Engineer", "Tech Lead", "Engineering Manager", "QA Engineer"],
        subjects: [
          "Version Control with Git", "Clean Code", "Debugging", "Testing Fundamentals", "Unit Testing",
          "Integration Testing", "Software Design Patterns", "Object-Oriented Design", "Functional Programming",
          "System Design", "API Design", "Code Review Practice", "Agile and Scrum", "CI/CD Pipelines",
          "Technical Documentation", "Performance Optimisation", "Refactoring Legacy Code",
        ],
      },
      {
        name: "Web Development",
        tier: 3,
        access: "standard",
        careers: ["Frontend Developer", "Backend Developer", "Full-Stack Engineer"],
        subjects: [
          "HTML", "CSS", "Responsive Design", "JavaScript Basics", "DOM Manipulation", "Modern JavaScript",
          "TypeScript", "React", "State Management", "Web Accessibility", "Node.js", "REST APIs",
          "GraphQL", "Authentication and Sessions", "Databases for Web Apps", "Web Performance",
          "Web Security", "Progressive Web Apps", "Deployment and Hosting",
        ],
      },
      {
        name: "Mobile Development",
        tier: 3,
        access: "standard",
        careers: ["Android Developer", "iOS Developer", "Mobile Engineer"],
        subjects: [
          "Mobile App Concepts", "UI Layout for Mobile", "Android Basics", "Kotlin", "iOS Basics", "Swift",
          "React Native", "Flutter", "Mobile Navigation", "Local Storage", "Push Notifications",
          "Mobile APIs and Networking", "App Store Publishing", "Mobile Performance and Battery",
        ],
      },
      {
        name: "Data Science",
        tier: 3,
        access: "standard",
        careers: ["Data Scientist", "Data Analyst", "ML Engineer", "BI Developer"],
        subjects: [
          "Data Literacy", "Spreadsheets for Analysis", "SQL", "Python for Data", "Pandas and DataFrames",
          "Data Cleaning", "Exploratory Data Analysis", "Data Visualisation", "Statistical Inference",
          "Regression Analysis", "Classification Models", "Feature Engineering", "Model Evaluation",
          "Time Series Analysis", "Big Data Tools", "Experiment Design and A/B Testing", "Data Storytelling",
        ],
      },
      {
        name: "Artificial Intelligence",
        tier: 4,
        access: "premium",
        careers: ["AI Engineer", "ML Researcher", "NLP Engineer", "AI Product Manager"],
        subjects: [
          "Introduction to AI", "Search and Planning", "Knowledge Representation", "Machine Learning",
          "Supervised Learning", "Unsupervised Learning", "Reinforcement Learning", "Deep Learning",
          "Neural Networks", "Backpropagation", "Convolutional Neural Networks", "Recurrent Neural Networks",
          "Transformers", "Attention Mechanisms", "Large Language Models", "Prompt Engineering",
          "Retrieval Augmented Generation", "Fine-Tuning and Adapters", "Computer Vision",
          "Natural Language Processing", "Speech Recognition", "Generative Models", "MLOps",
          "AI Ethics and Safety", "AI Alignment Research",
        ],
      },
      {
        name: "Cybersecurity",
        tier: 3,
        access: "premium",
        careers: ["Security Analyst", "Penetration Tester", "Security Engineer", "CISO"],
        subjects: [
          "Security Fundamentals", "Threats and Attack Types", "Cryptography Basics", "Public Key Infrastructure",
          "Network Security", "Web Application Security", "OWASP Top 10", "Identity and Access Management",
          "Secure Coding", "Penetration Testing", "Vulnerability Management", "Incident Response",
          "Digital Forensics", "Malware Analysis", "Cloud Security", "Security Operations Centre",
          "Governance Risk and Compliance", "Zero Trust Architecture",
        ],
      },
      {
        name: "Cloud Computing",
        tier: 3,
        access: "standard",
        careers: ["Cloud Engineer", "DevOps Engineer", "Site Reliability Engineer"],
        subjects: [
          "Cloud Concepts", "Virtualisation", "Containers and Docker", "Kubernetes", "Infrastructure as Code",
          "Serverless Computing", "Cloud Storage", "Cloud Networking", "Cloud Databases", "Observability",
          "Scaling and Load Balancing", "Cost Optimisation", "Disaster Recovery", "Cloud Migration",
        ],
      },
      {
        name: "Networking",
        tier: 3,
        access: "standard",
        careers: ["Network Engineer", "Network Administrator", "Solutions Architect"],
        subjects: [
          "Networking Basics", "OSI Model", "TCP/IP", "IP Addressing and Subnetting", "Routing", "Switching",
          "DNS", "DHCP", "VPNs", "Wireless Networks", "Network Troubleshooting", "Firewalls",
          "Network Monitoring", "SD-WAN and Modern Networking",
        ],
      },
      {
        name: "Information Technology",
        tier: 2,
        access: "free",
        careers: ["IT Support Specialist", "Systems Administrator", "IT Manager"],
        subjects: [
          "IT Fundamentals", "Hardware Basics", "Operating System Administration", "Windows Administration",
          "Linux Administration", "Command Line", "Shell Scripting", "Help Desk Practice", "Backup and Recovery",
          "Asset Management", "IT Service Management", "IT Procurement",
        ],
      },
      {
        name: "Game Development",
        tier: 5,
        access: "standard",
        careers: ["Game Developer", "Level Designer", "Technical Artist"],
        subjects: [
          "Game Design Basics", "Game Loops", "2D Game Programming", "3D Game Programming", "Unity",
          "Unreal Engine", "Game Physics", "Game AI", "Level Design", "Game Art Pipeline", "Game Audio",
          "Multiplayer Networking", "Game Monetisation", "Publishing a Game",
        ],
      },
      {
        name: "Robotics",
        tier: 4,
        access: "premium",
        careers: ["Robotics Engineer", "Automation Engineer", "Control Systems Engineer"],
        subjects: [
          "Robotics Basics", "Sensors and Actuators", "Microcontrollers", "Arduino", "Raspberry Pi",
          "Kinematics", "Robot Control Systems", "Path Planning", "Computer Vision for Robots", "ROS",
          "Industrial Automation", "Drone Systems", "Humanoid Robotics",
        ],
      },
    ],
  },
  {
    id: "science",
    name: "Science",
    icon: "🔬",
    blurb: "How the natural and physical world works, from cells to galaxies.",
    fields: [
      {
        name: "Biology",
        tier: 2,
        access: "free",
        careers: ["Biologist", "Laboratory Scientist", "Biotech Researcher", "Teacher"],
        subjects: [
          "Living Things", "Cell Biology", "Cell Division", "Genetics", "DNA and RNA", "Evolution",
          "Human Biology", "Anatomy", "Cardiovascular System", "Respiratory System", "Digestive System",
          "Nervous System", "Immune System", "Endocrine System", "Reproduction", "Microbiology",
          "Botany", "Zoology", "Ecology", "Biotechnology", "Molecular Biology", "Computational Biology",
        ],
      },
      {
        name: "Chemistry",
        tier: 2,
        access: "free",
        careers: ["Chemist", "Chemical Engineer", "Pharmacologist", "Quality Analyst"],
        subjects: [
          "Matter and States", "Atomic Structure", "Periodic Table", "Chemical Bonding", "Chemical Reactions",
          "Stoichiometry", "Acids Bases and Salts", "Redox Reactions", "Thermochemistry", "Chemical Kinetics",
          "Chemical Equilibrium", "Electrochemistry", "Organic Chemistry", "Hydrocarbons", "Polymers",
          "Analytical Chemistry", "Inorganic Chemistry", "Physical Chemistry", "Biochemistry",
        ],
      },
      {
        name: "Physics",
        tier: 2,
        access: "free",
        careers: ["Physicist", "Engineer", "Research Scientist", "Teacher"],
        subjects: [
          "Measurement and Units", "Motion and Kinematics", "Forces and Newton's Laws", "Work Energy and Power",
          "Momentum", "Gravitation", "Waves", "Sound", "Light and Optics", "Heat and Thermodynamics",
          "Electricity", "Circuits", "Magnetism", "Electromagnetism", "Modern Physics", "Atomic Physics",
          "Nuclear Physics", "Quantum Mechanics", "Relativity", "Astrophysics", "Particle Physics",
        ],
      },
      {
        name: "Earth Science",
        tier: 2,
        access: "free",
        careers: ["Geologist", "Environmental Consultant", "Meteorologist"],
        subjects: [
          "The Earth System", "Rocks and Minerals", "Plate Tectonics", "Volcanoes and Earthquakes",
          "Weathering and Erosion", "Soil Science", "Oceanography", "Meteorology", "Climate Systems",
          "Hydrology", "Natural Hazards", "Geological Time",
        ],
      },
      {
        name: "Environmental Science",
        tier: 2,
        access: "free",
        careers: ["Environmental Scientist", "Sustainability Officer", "Conservationist"],
        subjects: [
          "Ecosystems", "Biodiversity", "Pollution", "Waste Management", "Water Resources",
          "Climate Change", "Carbon Footprint", "Renewable Energy", "Sustainable Development",
          "Environmental Policy", "Conservation Biology", "Environmental Impact Assessment",
        ],
      },
      {
        name: "Astronomy and Space Science",
        tier: 4,
        access: "standard",
        careers: ["Astronomer", "Space Systems Engineer", "Science Communicator"],
        subjects: [
          "The Night Sky", "Solar System", "The Sun", "Planets and Moons", "Stars and Stellar Evolution",
          "Galaxies", "Cosmology", "Black Holes", "Telescopes and Observation", "Space Missions",
          "Rocketry Basics", "Orbital Mechanics", "Exoplanets", "Astrobiology",
        ],
      },
      {
        name: "Statistics",
        tier: 2,
        access: "free",
        careers: ["Statistician", "Data Analyst", "Research Analyst", "Actuary"],
        subjects: [
          "Descriptive Statistics", "Data Collection and Sampling", "Probability Distributions",
          "Normal Distribution", "Confidence Intervals", "Hypothesis Testing", "Correlation",
          "Linear Regression", "ANOVA", "Non-Parametric Tests", "Bayesian Statistics", "Survey Methodology",
        ],
      },
    ],
  },
  {
    id: "health",
    name: "Medicine and Health",
    icon: "🩺",
    blurb: "Health education, clinical foundations and care sciences.",
    fields: [
      {
        name: "Medicine",
        tier: 3,
        access: "pro",
        careers: ["Doctor", "Medical Researcher", "Clinical Officer"],
        subjects: [
          "Introduction to Medicine", "Medical Terminology", "Human Anatomy", "Physiology", "Histology",
          "Pathology", "Pharmacology", "Microbiology for Medicine", "Immunology", "Clinical Examination",
          "Internal Medicine", "Surgery Basics", "Paediatrics", "Obstetrics and Gynaecology", "Psychiatry",
          "Emergency Medicine", "Radiology Basics", "Medical Ethics", "Evidence-Based Medicine",
        ],
      },
      {
        name: "Nursing and Care",
        tier: 3,
        access: "standard",
        careers: ["Nurse", "Care Assistant", "Community Health Worker"],
        subjects: [
          "Foundations of Nursing", "Patient Safety", "Vital Signs", "Infection Control", "Wound Care",
          "Medication Administration", "Maternal and Child Health", "Elderly Care", "Mental Health Nursing",
          "Nursing Documentation", "Palliative Care", "Community Nursing",
        ],
      },
      {
        name: "Public Health",
        tier: 3,
        access: "standard",
        careers: ["Public Health Officer", "Epidemiologist", "Health Policy Analyst"],
        subjects: [
          "Introduction to Public Health", "Epidemiology", "Biostatistics", "Health Promotion",
          "Communicable Diseases", "Non-Communicable Diseases", "Environmental Health", "Nutrition and Public Health",
          "Health Systems", "Global Health", "Health Policy", "Outbreak Investigation",
        ],
      },
      {
        name: "Nutrition and Wellbeing",
        tier: 1,
        access: "free",
        careers: ["Nutritionist", "Dietitian", "Wellness Coach"],
        subjects: [
          "Food Groups", "Macronutrients", "Micronutrients", "Reading Food Labels", "Balanced Diets",
          "Hydration", "Nutrition Across the Lifespan", "Sports Nutrition", "Weight Management",
          "Food Safety", "Diet and Chronic Disease", "Meal Planning",
        ],
      },
      {
        name: "Pharmacy",
        tier: 3,
        access: "pro",
        careers: ["Pharmacist", "Pharmacy Technician", "Regulatory Affairs Officer"],
        subjects: [
          "Introduction to Pharmacy", "Pharmaceutical Calculations", "Pharmacology Basics", "Drug Classes",
          "Pharmacokinetics", "Pharmaceutics", "Dispensing Practice", "Pharmacy Law and Ethics",
          "Clinical Pharmacy", "Pharmacovigilance",
        ],
      },
      {
        name: "Veterinary Science",
        tier: 3,
        access: "pro",
        careers: ["Veterinarian", "Veterinary Technician", "Animal Health Officer"],
        subjects: [
          "Animal Biology", "Animal Anatomy", "Animal Physiology", "Animal Nutrition", "Animal Husbandry",
          "Veterinary Pathology", "Veterinary Pharmacology", "Common Animal Diseases", "Veterinary Surgery Basics",
          "Livestock Health Management", "Companion Animal Care",
        ],
      },
      {
        name: "Neuroscience",
        tier: 4,
        access: "premium",
        careers: ["Neuroscientist", "Research Scientist", "Neurotechnology Engineer"],
        subjects: [
          "Introduction to Neuroscience", "Neurons and Synapses", "Neuroanatomy", "Sensory Systems",
          "Motor Systems", "Learning and Memory", "Neuroplasticity", "Cognitive Neuroscience",
          "Computational Neuroscience", "Neurological Disorders", "Brain Imaging Methods",
        ],
      },
    ],
  },
  {
    id: "engineering",
    name: "Engineering and Built Environment",
    icon: "⚙️",
    blurb: "Designing, building and maintaining the physical world.",
    fields: [
      {
        name: "Engineering Foundations",
        tier: 2,
        access: "free",
        careers: ["Engineer", "Technician", "Project Engineer"],
        subjects: [
          "Engineering Mathematics", "Engineering Drawing", "Statics", "Dynamics", "Materials Science",
          "Thermodynamics", "Fluid Mechanics", "Engineering Design Process", "Measurement and Instrumentation",
          "Engineering Ethics", "Health and Safety Engineering",
        ],
      },
      {
        name: "Mechanical Engineering",
        tier: 3,
        access: "standard",
        careers: ["Mechanical Engineer", "Design Engineer", "Maintenance Engineer"],
        subjects: [
          "Mechanics of Materials", "Machine Elements", "Manufacturing Processes", "CAD Modelling",
          "Heat Transfer", "Internal Combustion Engines", "HVAC Systems", "Mechanical Vibrations",
          "Finite Element Analysis", "Mechatronics", "Maintenance Engineering",
        ],
      },
      {
        name: "Electrical and Electronics Engineering",
        tier: 3,
        access: "standard",
        careers: ["Electrical Engineer", "Electronics Engineer", "Power Systems Engineer"],
        subjects: [
          "Circuit Theory", "DC Circuits", "AC Circuits", "Semiconductors", "Diodes and Transistors",
          "Analogue Electronics", "Digital Electronics", "Logic Gates", "Microprocessors", "Embedded Systems",
          "Signals and Systems", "Control Systems", "Power Electronics", "Electrical Machines",
          "Power Systems", "Renewable Power Systems", "PCB Design",
        ],
      },
      {
        name: "Civil Engineering",
        tier: 3,
        access: "standard",
        careers: ["Civil Engineer", "Structural Engineer", "Site Engineer"],
        subjects: [
          "Surveying", "Construction Materials", "Structural Analysis", "Reinforced Concrete Design",
          "Steel Design", "Geotechnical Engineering", "Foundation Design", "Highway Engineering",
          "Water Supply Engineering", "Drainage and Sewerage", "Construction Management", "Quantity Surveying",
        ],
      },
      {
        name: "Chemical Engineering",
        tier: 3,
        access: "standard",
        careers: ["Process Engineer", "Plant Engineer", "Petroleum Engineer"],
        subjects: [
          "Material and Energy Balances", "Fluid Flow Operations", "Heat Transfer Operations",
          "Mass Transfer", "Separation Processes", "Reaction Engineering", "Process Control",
          "Plant Design", "Process Safety", "Petroleum Refining",
        ],
      },
      {
        name: "Architecture",
        tier: 3,
        access: "standard",
        careers: ["Architect", "Architectural Technologist", "Urban Designer"],
        subjects: [
          "Architectural Drawing", "Design Studio Basics", "History of Architecture", "Building Technology",
          "Structures for Architects", "Environmental Design", "Building Services", "CAD and BIM",
          "Urban Planning", "Landscape Design", "Sustainable Architecture", "Building Regulations",
        ],
      },
      {
        name: "Construction and Skilled Trades",
        tier: 5,
        access: "free",
        careers: ["Electrician", "Plumber", "Welder", "Carpenter", "Site Supervisor"],
        subjects: [
          "Site Safety", "Reading Building Plans", "Masonry", "Carpentry", "Woodworking", "Plumbing Basics",
          "Electrical Installation", "Wiring and Testing", "Welding", "Tiling and Finishing", "Painting and Decorating",
          "Roofing", "Solar Panel Installation", "Air Conditioning Installation", "Estimating and Costing",
        ],
      },
    ],
  },
  {
    id: "business",
    name: "Business, Finance and Economics",
    icon: "📈",
    blurb: "How organisations create, measure and manage value.",
    fields: [
      {
        name: "Business Studies",
        tier: 2,
        access: "free",
        careers: ["Business Analyst", "Operations Manager", "Founder"],
        subjects: [
          "Introduction to Business", "Business Environment", "Business Ownership Types", "Business Planning",
          "Operations Management", "Supply Chain Basics", "Customer Service", "Business Ethics",
          "Business Law Basics", "Business Communication", "Quality Management", "Business Strategy",
        ],
      },
      {
        name: "Economics",
        tier: 2,
        access: "free",
        careers: ["Economist", "Policy Analyst", "Financial Analyst"],
        subjects: [
          "Introduction to Economics", "Scarcity and Choice", "Demand and Supply", "Elasticity",
          "Market Structures", "Microeconomics", "Macroeconomics", "National Income", "Inflation",
          "Unemployment", "Monetary Policy", "Fiscal Policy", "International Trade", "Development Economics",
          "Econometrics", "Behavioural Economics",
        ],
      },
      {
        name: "Accounting",
        tier: 2,
        access: "free",
        careers: ["Accountant", "Auditor", "Financial Controller"],
        subjects: [
          "Accounting Basics", "Double Entry Bookkeeping", "Journals and Ledgers", "Trial Balance",
          "Financial Statements", "Income Statement", "Balance Sheet", "Cash Flow Statement", "Depreciation",
          "Inventory Accounting", "Partnership Accounts", "Company Accounts", "Cost Accounting",
          "Management Accounting", "Budgeting and Variance", "Auditing", "Taxation", "IFRS Standards",
        ],
      },
      {
        name: "Finance",
        tier: 3,
        access: "standard",
        careers: ["Financial Analyst", "Investment Banker", "Treasury Analyst", "CFO"],
        subjects: [
          "Introduction to Finance", "Time Value of Money", "Financial Statement Analysis", "Corporate Finance",
          "Capital Budgeting", "Cost of Capital", "Working Capital Management", "Valuation",
          "Financial Modelling", "Risk and Return", "Portfolio Management", "Derivatives", "Fixed Income",
          "Mergers and Acquisitions", "Financial Engineering",
        ],
      },
      {
        name: "Banking and Investment",
        tier: 3,
        access: "standard",
        careers: ["Banker", "Credit Analyst", "Wealth Manager", "Compliance Officer"],
        subjects: [
          "How Banks Work", "Retail Banking", "Corporate Banking", "Credit Analysis", "Loan Underwriting",
          "Payments and Settlement", "Digital Banking and Fintech", "Anti-Money Laundering", "Capital Markets",
          "Stock Market Investing", "Bonds and Treasury Bills", "Cryptoassets Overview", "Financial Regulation",
        ],
      },
      {
        name: "Entrepreneurship",
        tier: 1,
        access: "free",
        careers: ["Founder", "Small Business Owner", "Product Manager"],
        subjects: [
          "Finding Business Ideas", "Market Research", "Validating a Business Idea", "Business Model Canvas",
          "Writing a Business Plan", "Pricing Strategy", "Bootstrapping and Funding", "Pitching Investors",
          "Registering a Business", "Small Business Accounting", "Growth Strategy", "Scaling Operations",
          "Digital Product Business", "Freelancing Business",
        ],
      },
      {
        name: "Marketing",
        tier: 3,
        access: "free",
        careers: ["Marketing Manager", "Growth Marketer", "Brand Manager", "SEO Specialist"],
        subjects: [
          "Marketing Fundamentals", "Market Segmentation", "Consumer Behaviour", "Branding", "Marketing Mix",
          "Digital Marketing", "Content Marketing", "Social Media Marketing", "Search Engine Optimisation",
          "Paid Advertising", "Email Marketing", "Copywriting", "Marketing Analytics", "Sales Funnels",
          "Public Relations", "Marketing Strategy",
        ],
      },
      {
        name: "Management and Leadership",
        tier: 3,
        access: "standard",
        careers: ["Manager", "Team Lead", "Operations Director", "HR Manager"],
        subjects: [
          "Principles of Management", "Planning and Organising", "Leadership Styles", "Team Building",
          "Motivation Theories", "Delegation", "Performance Management", "Human Resource Management",
          "Recruitment and Selection", "Organisational Behaviour", "Change Management", "Project Management",
          "Agile Project Management", "Strategic Management", "Corporate Governance",
        ],
      },
    ],
  },
  {
    id: "law",
    name: "Law, Politics and Society",
    icon: "⚖️",
    blurb: "Rules, power, institutions and how societies organise themselves.",
    fields: [
      {
        name: "Law",
        tier: 3,
        access: "standard",
        careers: ["Lawyer", "Legal Researcher", "Compliance Specialist", "Paralegal"],
        subjects: [
          "Introduction to Law", "Legal Systems of the World", "Sources of Law", "Legal Reasoning",
          "Constitutional Law", "Criminal Law", "Law of Contract", "Law of Torts", "Property Law",
          "Family Law", "Company Law", "Employment Law", "Administrative Law", "Evidence",
          "Civil Procedure", "International Law", "Human Rights Law", "Intellectual Property Law",
          "Data Protection Law", "Legal Drafting", "Legal Research Methods",
        ],
      },
      {
        name: "Political Science",
        tier: 2,
        access: "free",
        careers: ["Policy Analyst", "Political Researcher", "Civil Servant"],
        subjects: [
          "Introduction to Politics", "Political Ideologies", "Democracy", "Systems of Government",
          "Elections and Voting", "Political Parties", "Comparative Politics", "Political Theory",
          "Public Opinion", "Political Economy", "Conflict and Peace Studies",
        ],
      },
      {
        name: "Government and Public Administration",
        tier: 3,
        access: "standard",
        careers: ["Civil Servant", "Public Administrator", "Local Government Officer"],
        subjects: [
          "Public Administration Basics", "Public Policy Process", "Public Finance", "Local Government",
          "Public Sector Ethics", "E-Government", "Public Procurement", "Programme Evaluation",
          "Regulatory Affairs", "Public Service Delivery",
        ],
      },
      {
        name: "International Relations",
        tier: 3,
        access: "standard",
        careers: ["Diplomat", "International Development Officer", "Foreign Policy Analyst"],
        subjects: [
          "Introduction to International Relations", "IR Theories", "Diplomacy", "International Organisations",
          "United Nations System", "Global Security", "Geopolitics", "International Trade Policy",
          "Foreign Policy Analysis", "Humanitarian Affairs", "Regional Integration",
        ],
      },
      {
        name: "Sociology",
        tier: 2,
        access: "free",
        careers: ["Social Researcher", "Community Development Officer", "Policy Analyst"],
        subjects: [
          "Introduction to Sociology", "Culture and Society", "Socialisation", "Social Institutions",
          "Family and Kinship", "Social Stratification", "Gender and Society", "Urban Sociology",
          "Deviance and Crime", "Social Change", "Research Methods in Sociology",
        ],
      },
      {
        name: "Psychology",
        tier: 2,
        access: "free",
        careers: ["Psychologist", "Counsellor", "UX Researcher", "HR Specialist"],
        subjects: [
          "Introduction to Psychology", "Biological Psychology", "Sensation and Perception", "Learning Theories",
          "Memory", "Cognition", "Developmental Psychology", "Personality Theories", "Social Psychology",
          "Abnormal Psychology", "Health Psychology", "Counselling Skills", "Research Methods in Psychology",
          "Educational Psychology", "Industrial and Organisational Psychology",
        ],
      },
      {
        name: "Philosophy",
        tier: 2,
        access: "free",
        careers: ["Researcher", "Ethicist", "Writer", "Policy Advisor"],
        subjects: [
          "Introduction to Philosophy", "Logic", "Epistemology", "Metaphysics", "Ethics", "Applied Ethics",
          "Political Philosophy", "Philosophy of Mind", "Philosophy of Science", "Ancient Philosophy",
          "Modern Philosophy", "African Philosophy", "Eastern Philosophy",
        ],
      },
      {
        name: "Religious and Cultural Studies",
        tier: 5,
        access: "free",
        careers: ["Researcher", "Teacher", "Community Leader", "Cultural Officer"],
        subjects: [
          "Study of World Religions", "Comparative Religion", "Religion and Society", "Sacred Texts as Literature",
          "Religious Ethics", "Cultural Heritage", "Traditional Belief Systems", "Interfaith Dialogue",
          "Religion and Law", "Cultural Anthropology",
        ],
      },
    ],
  },
  {
    id: "humanities",
    name: "Humanities and Languages",
    icon: "📚",
    blurb: "Languages, history, geography and the record of human experience.",
    fields: [
      {
        name: "History",
        tier: 2,
        access: "free",
        careers: ["Historian", "Archivist", "Teacher", "Researcher"],
        subjects: [
          "What is History", "Ancient Civilisations", "Ancient Egypt", "Greece and Rome", "Medieval World",
          "African History", "Pre-Colonial Africa", "Colonialism", "Independence Movements", "World War I",
          "World War II", "Cold War", "Modern World History", "Economic History", "Historiography",
        ],
      },
      {
        name: "Geography",
        tier: 2,
        access: "free",
        careers: ["Geographer", "GIS Analyst", "Urban Planner", "Teacher"],
        subjects: [
          "Map Reading", "Physical Geography", "Landforms", "Weather and Climate", "Rivers and Coasts",
          "Population Geography", "Settlement Geography", "Economic Geography", "Agricultural Geography",
          "Regional Geography", "Remote Sensing", "Geographic Information Systems",
        ],
      },
      {
        name: "Literature",
        tier: 2,
        access: "free",
        careers: ["Writer", "Literary Critic", "Teacher", "Publisher"],
        subjects: [
          "Introduction to Literature", "Poetry", "Prose and the Novel", "Drama", "Literary Devices",
          "African Literature", "English Literature", "World Literature", "Literary Criticism",
          "Comparative Literature", "Set Text Analysis",
        ],
      },
      {
        name: "Languages",
        tier: 1,
        access: "free",
        careers: ["Translator", "Interpreter", "Language Teacher", "Localisation Specialist"],
        subjects: [
          "English as a Second Language", "French", "Spanish", "Portuguese", "German", "Italian", "Arabic",
          "Mandarin Chinese", "Swahili", "Yoruba", "Igbo", "Hausa", "Nigerian Pidgin", "Hindi", "Japanese",
          "Korean", "Russian", "Sign Language Basics", "Translation Skills", "Interpretation Skills",
        ],
      },
      {
        name: "Communication and Journalism",
        tier: 3,
        access: "standard",
        careers: ["Journalist", "Editor", "PR Officer", "Content Strategist"],
        subjects: [
          "Introduction to Mass Communication", "News Writing", "Reporting", "Interviewing", "Feature Writing",
          "Editing and Subediting", "Broadcast Journalism", "Data Journalism", "Investigative Journalism",
          "Media Law and Ethics", "Media Studies", "Digital Publishing", "Fact-Checking",
        ],
      },
      {
        name: "Education and Teaching",
        tier: 2,
        access: "free",
        careers: ["Teacher", "Instructional Designer", "School Administrator", "Tutor"],
        subjects: [
          "Foundations of Education", "Child Development", "Learning Theories", "Curriculum Design",
          "Lesson Planning", "Classroom Management", "Assessment and Evaluation", "Inclusive Education",
          "Special Needs Education", "Educational Technology", "Instructional Design", "Teaching Practice",
          "Adult Education", "School Leadership",
        ],
      },
    ],
  },
  {
    id: "creative",
    name: "Creative Arts and Design",
    icon: "🎨",
    blurb: "Visual, musical, cinematic and design craft.",
    fields: [
      {
        name: "Visual Arts",
        tier: 5,
        access: "free",
        careers: ["Artist", "Illustrator", "Art Teacher"],
        subjects: [
          "Drawing Basics", "Sketching", "Shading and Value", "Perspective Drawing", "Figure Drawing",
          "Colour Theory", "Painting", "Watercolour", "Acrylic Painting", "Digital Illustration",
          "Sculpture", "Printmaking", "Art History", "Portfolio Building",
        ],
      },
      {
        name: "Graphic and Product Design",
        tier: 3,
        access: "standard",
        careers: ["Graphic Designer", "UI/UX Designer", "Brand Designer", "Product Designer"],
        subjects: [
          "Design Principles", "Typography", "Layout and Composition", "Colour in Design", "Logo Design",
          "Brand Identity", "Adobe Photoshop", "Adobe Illustrator", "Figma", "UI Design", "UX Research",
          "Wireframing and Prototyping", "Design Systems", "Packaging Design", "Print Production",
        ],
      },
      {
        name: "Music",
        tier: 5,
        access: "free",
        careers: ["Musician", "Producer", "Music Teacher", "Sound Engineer"],
        subjects: [
          "Music Basics", "Rhythm and Timing", "Reading Music Notation", "Music Theory", "Scales and Keys",
          "Chords and Harmony", "Ear Training", "Singing Technique", "Piano", "Guitar", "Drums",
          "Songwriting", "Music Production", "Digital Audio Workstations", "Mixing", "Mastering", "Music Business",
        ],
      },
      {
        name: "Film, Video and Animation",
        tier: 5,
        access: "standard",
        careers: ["Filmmaker", "Video Editor", "Animator", "Motion Designer"],
        subjects: [
          "Introduction to Film", "Screenwriting", "Storyboarding", "Cinematography", "Lighting for Film",
          "Camera Operation", "Video Editing", "Colour Grading", "Sound Design", "Motion Graphics",
          "2D Animation", "3D Animation", "Blender", "Visual Effects", "Documentary Production",
          "Short Film Production", "Distribution and Festivals",
        ],
      },
      {
        name: "Photography",
        tier: 5,
        access: "free",
        careers: ["Photographer", "Photo Editor", "Content Creator"],
        subjects: [
          "Camera Basics", "Exposure Triangle", "Composition", "Natural Light Photography", "Studio Lighting",
          "Portrait Photography", "Landscape Photography", "Event Photography", "Product Photography",
          "Mobile Photography", "Photo Editing with Lightroom", "Retouching", "Photography Business",
        ],
      },
      {
        name: "Fashion and Textiles",
        tier: 5,
        access: "free",
        careers: ["Fashion Designer", "Tailor", "Stylist", "Textile Technologist"],
        subjects: [
          "Introduction to Fashion", "Fashion Sketching", "Body Measurement", "Pattern Drafting", "Sewing Basics",
          "Machine Sewing", "Garment Construction", "Tailoring", "Fabric Science", "Fashion Illustration",
          "Fashion Styling", "Fashion Business", "Sustainable Fashion",
        ],
      },
      {
        name: "3D and Immersive Design",
        tier: 4,
        access: "premium",
        careers: ["3D Artist", "Technical Artist", "AR/VR Developer"],
        subjects: [
          "3D Modelling Basics", "Polygon Modelling", "Sculpting", "Texturing", "UV Mapping", "Lighting and Rendering",
          "Rigging", "3D Animation Principles", "Environment Design", "Virtual Reality Design",
          "Augmented Reality Design", "Real-Time Rendering",
        ],
      },
    ],
  },
  {
    id: "practical",
    name: "Practical and Life Skills",
    icon: "🛠️",
    blurb: "Real-world skills that pay off immediately.",
    fields: [
      {
        name: "Home and Life Skills",
        tier: 5,
        access: "free",
        careers: ["Home Manager", "Handyperson", "Caregiver"],
        subjects: [
          "Time Management", "Home Budgeting", "Basic Home Repairs", "Home Electrical Safety", "Plumbing Fixes",
          "Cleaning and Organisation", "Laundry and Fabric Care", "Gardening Basics", "Home Safety",
          "First Aid", "Emergency Preparedness", "Parenting Skills",
        ],
      },
      {
        name: "Culinary Arts",
        tier: 5,
        access: "free",
        careers: ["Chef", "Caterer", "Food Entrepreneur", "Baker"],
        subjects: [
          "Kitchen Safety and Hygiene", "Knife Skills", "Cooking Methods", "Nigerian Cuisine", "African Cuisine",
          "Continental Cuisine", "Asian Cuisine", "Baking Basics", "Bread Making", "Pastry and Cakes",
          "Sauces and Stocks", "Menu Planning", "Food Costing", "Catering Business", "Food Presentation",
        ],
      },
      {
        name: "Automotive and Mechanics",
        tier: 5,
        access: "free",
        careers: ["Auto Mechanic", "Auto Electrician", "Fleet Manager"],
        subjects: [
          "How Cars Work", "Engine Basics", "Routine Car Maintenance", "Oil and Fluids", "Brake Systems",
          "Suspension and Steering", "Car Electrical Systems", "Battery and Charging", "Diagnostics and OBD",
          "Transmission Systems", "Air Conditioning Systems", "Electric Vehicles", "Motorcycle Maintenance",
        ],
      },
      {
        name: "Personal Development",
        tier: 1,
        access: "free",
        careers: ["Coach", "Trainer", "Team Lead"],
        subjects: [
          "Goal Setting", "Habits and Routines", "Focus and Deep Work", "Productivity Systems", "Note Taking",
          "Memory Techniques", "Study Skills", "Exam Technique", "Emotional Intelligence", "Stress Management",
          "Resilience", "Confidence Building", "Discipline and Consistency", "Mindfulness",
        ],
      },
      {
        name: "Career Development",
        tier: 1,
        access: "free",
        careers: ["Any career", "Recruiter", "Career Coach"],
        subjects: [
          "Choosing a Career", "CV and Resume Writing", "Cover Letters", "LinkedIn Profile", "Job Search Strategy",
          "Interview Preparation", "Technical Interviews", "Salary Negotiation", "Workplace Etiquette",
          "Networking", "Personal Branding", "Remote Work Skills", "Freelancing Skills", "Career Transitions",
        ],
      },
      {
        name: "Sports and Fitness",
        tier: 5,
        access: "free",
        careers: ["Coach", "Personal Trainer", "PE Teacher", "Sports Analyst"],
        subjects: [
          "Physical Education Basics", "Fitness Fundamentals", "Strength Training", "Cardio Training",
          "Flexibility and Mobility", "Football Skills", "Basketball Skills", "Athletics", "Swimming",
          "Sports Nutrition Basics", "Injury Prevention", "Coaching Fundamentals", "Sports Psychology",
        ],
      },
    ],
  },
  {
    id: "industry",
    name: "Industry, Agriculture and Services",
    icon: "🚜",
    blurb: "Food systems, logistics, hospitality and the service economy.",
    fields: [
      {
        name: "Agriculture",
        tier: 2,
        access: "free",
        careers: ["Agronomist", "Farm Manager", "Agribusiness Owner"],
        subjects: [
          "Introduction to Agriculture", "Soil Fertility", "Crop Production", "Cereal Crops", "Vegetable Farming",
          "Irrigation", "Pest and Disease Control", "Livestock Production", "Poultry Farming", "Fish Farming",
          "Agricultural Mechanisation", "Post-Harvest Handling", "Agribusiness and Marketing",
          "Agricultural Extension", "Climate-Smart Agriculture",
        ],
      },
      {
        name: "Hospitality and Tourism",
        tier: 5,
        access: "free",
        careers: ["Hotel Manager", "Travel Consultant", "Events Manager"],
        subjects: [
          "Introduction to Hospitality", "Front Office Operations", "Housekeeping Operations", "Food and Beverage Service",
          "Customer Experience", "Hotel Revenue Management", "Tourism Fundamentals", "Travel Operations",
          "Event Planning", "Destination Marketing", "Sustainable Tourism",
        ],
      },
      {
        name: "Transport and Logistics",
        tier: 3,
        access: "standard",
        careers: ["Logistics Manager", "Supply Chain Analyst", "Fleet Manager"],
        subjects: [
          "Introduction to Logistics", "Supply Chain Management", "Warehousing", "Inventory Management",
          "Freight and Shipping", "Customs and Trade Documentation", "Fleet Operations", "Route Optimisation",
          "Last-Mile Delivery", "Procurement", "Logistics Technology",
        ],
      },
      {
        name: "Aviation",
        tier: 3,
        access: "premium",
        careers: ["Pilot", "Air Traffic Controller", "Aircraft Maintenance Engineer"],
        subjects: [
          "Introduction to Aviation", "Principles of Flight", "Aircraft Systems", "Aviation Meteorology",
          "Air Navigation", "Aviation Regulations", "Airport Operations", "Air Traffic Control Basics",
          "Aviation Safety", "Human Factors in Aviation", "Aircraft Maintenance Basics",
        ],
      },
      {
        name: "Maritime Studies",
        tier: 3,
        access: "premium",
        careers: ["Marine Officer", "Port Manager", "Marine Engineer"],
        subjects: [
          "Introduction to Maritime Studies", "Ship Types and Structure", "Navigation Basics", "Maritime Safety",
          "Marine Engineering Basics", "Port Operations", "Shipping Economics", "Maritime Law",
          "Cargo Handling", "Marine Environmental Protection",
        ],
      },
      {
        name: "Energy and Renewables",
        tier: 3,
        access: "standard",
        careers: ["Energy Analyst", "Solar Technician", "Energy Engineer"],
        subjects: [
          "Energy Fundamentals", "Fossil Fuels", "Electricity Generation", "Renewable Energy Overview",
          "Solar Energy", "Photovoltaics", "Solar Panel Systems", "Wind Energy", "Hydropower", "Biomass Energy",
          "Energy Storage and Batteries", "Energy Efficiency", "Off-Grid Systems", "Energy Policy",
        ],
      },
    ],
  },
  {
    id: "exams",
    name: "Exam Preparation",
    icon: "🏁",
    blurb: "Structured preparation for school, entrance, professional and language exams.",
    fields: [
      {
        name: "School and Entrance Exams",
        tier: 1,
        access: "free",
        careers: ["Student", "Tutor"],
        subjects: [
          "Common Entrance Preparation", "WAEC Preparation", "NECO Preparation", "JAMB/UTME Preparation",
          "Post-UTME Preparation", "GCSE Preparation", "A-Level Preparation", "SAT Preparation",
          "ACT Preparation", "IGCSE Preparation", "IB Diploma Preparation", "CBSE Board Preparation",
          "JEE Preparation", "NEET Preparation", "Scholarship Exam Preparation",
        ],
      },
      {
        name: "Professional and Certification Exams",
        tier: 3,
        access: "standard",
        careers: ["Certified Professional"],
        subjects: [
          "ICAN / ACCA Foundations", "CFA Level 1 Foundations", "PMP Foundations", "CompTIA A+ Foundations",
          "CompTIA Security+ Foundations", "AWS Cloud Practitioner Foundations", "Azure Fundamentals",
          "Google Data Analytics Foundations", "CCNA Foundations", "CISSP Foundations", "Bar Exam Study Skills",
          "Medical Licensing Exam Study Skills",
        ],
      },
      {
        name: "Language Proficiency Exams",
        tier: 2,
        access: "free",
        careers: ["Student", "Migrant Professional"],
        subjects: [
          "IELTS Preparation", "IELTS Listening", "IELTS Reading", "IELTS Writing", "IELTS Speaking",
          "TOEFL Preparation", "Duolingo English Test Preparation", "DELF French Preparation",
          "DELE Spanish Preparation", "HSK Chinese Preparation", "Goethe German Preparation",
        ],
      },
    ],
  },
];
