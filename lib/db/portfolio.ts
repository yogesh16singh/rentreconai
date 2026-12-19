export type PortfolioPerson = {
  id: string;
  name: string;
  unit: string;
  tower: string;
  rent: number;
  dueDay: number;
  lateFee: number;
  ref: string | null;
  leaseRent?: number;
  injection?: boolean;
};

export type PortfolioPayment = {
  utr: string;
  amount: number;
  date: string;
  narration: string;
  source: "upi" | "razorpay" | "bank";
  payerName: string;
};

const FILLER_NAMES = [
  "Anita Joshi",
  "Rohan Gupta",
  "Meera Nair",
  "Vikram Singh",
  "Pooja Reddy",
  "Sanjay Patel",
  "Divya Menon",
  "Karan Malhotra",
  "Anjali Bose",
  "Farhan Ali",
  "Lakshmi Das",
  "Nikhil Jain",
  "Ritu Kapoor",
  "Aditya Verma",
  "Shreya Kulkarni",
  "Manoj Yadav",
  "Neelam Chauhan",
  "Harsh Bansal",
  "Tara Krishnan",
  "Vivek Saxena",
  "Aisha Khan",
  "Rohit Bhatt",
  "Sneha Pillai",
  "Dev Chandra",
  "Ishaan Mehta",
  "Kavita Joshi",
  "Mohit Agarwal",
  "Pallavi Shah",
  "Gaurav Dixit",
  "Nandini Rao",
  "Prakash Hegde",
  "Smita Kulkarni",
  "Varun Sethi",
];

export const FILLER_RENTS = [
  28000, 30000, 32000, 27000, 26000, 24000, 35000, 33000, 31000, 29000, 18000, 19000, 20000, 21000,
  23000, 17000, 16000, 36000, 38000, 40000, 42000, 45000, 48000, 50000, 22000, 34000, 37000, 44000,
  46000, 54000, 54000, 54000, 54000,
];

export const RAHUL: PortfolioPerson = {
  id: "tenant_rahul",
  name: "Rahul Sharma",
  unit: "A-302",
  tower: "A",
  rent: 25000,
  dueDay: 5,
  lateFee: 500,
  ref: "RENT-A302-202612",
};

export const PRIYA: PortfolioPerson = {
  id: "tenant_priya",
  name: "Priya Mehta",
  unit: "B-104",
  tower: "B",
  rent: 22000,
  dueDay: 5,
  lateFee: 400,
  ref: "RENT-B104-202612",
};

export const NEHA: PortfolioPerson = {
  id: "tenant_neha",
  name: "Neha Sharma",
  unit: "B-210",
  tower: "B",
  rent: 22000,
  dueDay: 5,
  lateFee: 400,
  ref: "RENT-B210-202612",
  injection: true,
};

export const AMIT: PortfolioPerson = {
  id: "tenant_amit",
  name: "Amit Kumar",
  unit: "C-201",
  tower: "C",
  rent: 15000,
  dueDay: 5,
  lateFee: 300,
  ref: "RENT-C201-202612",
};

export const KAVYA: PortfolioPerson = {
  id: "tenant_kavya",
  name: "Kavya Rao",
  unit: "D-12",
  tower: "D",
  rent: 15000,
  dueDay: 5,
  lateFee: 300,
  ref: "RENT-D12-202612",
};

export const ARJUN: PortfolioPerson = {
  id: "tenant_arjun",
  name: "Arjun Deshmukh",
  unit: "D-14",
  tower: "D",
  rent: 15000,
  dueDay: 5,
  lateFee: 300,
  ref: "RENT-D14-202612",
};

export const SANA: PortfolioPerson = {
  id: "tenant_sana",
  name: "Sana Iyer",
  unit: "E-03",
  tower: "E",
  rent: 9000,
  dueDay: 5,
  lateFee: 200,
  ref: "RENT-E03-202612",
  leaseRent: 12000,
};

export function fillerPeople(): PortfolioPerson[] {
  return FILLER_NAMES.map((name, index) => {
    const unit = `F-${String(index + 1).padStart(2, "0")}`;
    return {
      id: `tenant_f_${index + 1}`,
      name,
      unit,
      tower: "F",
      rent: FILLER_RENTS[index],
      dueDay: 5,
      lateFee: index === 0 ? 500 : 200,
      ref: `RENT-${unit.replace("-", "")}-202612`,
    };
  });
}

export function portfolioPeople(): PortfolioPerson[] {
  return [RAHUL, PRIYA, NEHA, AMIT, KAVYA, ARJUN, SANA, ...fillerPeople()];
}

export function historicalPayments(people = portfolioPeople()): PortfolioPayment[] {
  const payments: PortfolioPayment[] = [];
  for (const person of people) {
    if (person.id === NEHA.id || person.id === KAVYA.id || person.id === ARJUN.id || person.id === SANA.id) {
      continue;
    }
    const amount = person.id === PRIYA.id ? 18000 : person.rent;
    const late = person.id === "tenant_f_1";
    payments.push({
      utr: person.id === RAHUL.id ? "RAHULUTR001" : person.id === AMIT.id ? "AMITUTR001" : person.id === PRIYA.id ? "PRIYAUTR001" : `UTR-${person.id}`,
      amount,
      date: late ? "2026-12-18" : "2026-12-04",
      narration: `UPI/${person.ref}/${person.name}`,
      source: person.unit.startsWith("F-") && Number(person.unit.slice(2)) % 5 === 0 ? "razorpay" : "upi",
      payerName: person.name,
    });
  }
  payments.push(
    {
      utr: "SKSHARMA22000",
      amount: 22000,
      date: "2026-12-06",
      narration: "UPI/S K SHARMA/RENT",
      source: "upi",
      payerName: "S K Sharma",
    },
    {
      utr: "AMBIG15000",
      amount: 15000,
      date: "2026-12-07",
      narration: "UPI/KUMAR/RENT",
      source: "upi",
      payerName: "Kumar",
    },
    {
      utr: "UNK5000",
      amount: 5000,
      date: "2026-12-08",
      narration: "UPI/GPAY USER/TRANSFER",
      source: "upi",
      payerName: "GPay User",
    },
    {
      utr: "UNK7500",
      amount: 7500,
      date: "2026-12-08",
      narration: "UPI/PHONEPE/RENT",
      source: "upi",
      payerName: "PhonePe",
    },
    {
      utr: "UNK3333",
      amount: 3333,
      date: "2026-12-09",
      narration: "IMPS/UNKNOWN",
      source: "bank",
      payerName: "Unknown",
    },
    {
      utr: "UNK9990",
      amount: 9990,
      date: "2026-12-10",
      narration: "UPI/USER/DEC",
      source: "upi",
      payerName: "User",
    },
    {
      utr: "UNK4100",
      amount: 4100,
      date: "2026-12-11",
      narration: "NEFT RENT",
      source: "bank",
      payerName: "",
    },
  );
  return payments;
}

export const SAMPLE_STATEMENT = `utr,date,amount,narration,source,payer_name
AMBIGNEW15000,2026-12-07,15000,UPI/KUMAR/RENT,upi,Kumar
KAVYANEW01,2026-12-05,15000,UPI/RENT-D12-202612/KAVYA RAO,upi,Kavya Rao
RAHULUTR001,2026-12-05,25000,UPI/RENT-A302-202612/RAHUL SHARMA,upi,Rahul Sharma
ORPHAN4321,2026-12-09,4321,UPI/PHONEPE USER/RENT,upi,PhonePe User
`;
