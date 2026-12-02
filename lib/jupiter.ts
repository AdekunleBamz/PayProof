// Jupiter swap API: exact-output quotes so the freelancer receives an exact USDC amount.
const BASE = (process.env.JUPITER_API_URL || 'https://lite-api.jup.ag/swap/v1').replace(/\/$/, '');

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', accept: 'application/json' };
  if (process.env.JUPITER_API_KEY) h['x-api-key'] = process.env.JUPITER_API_KEY;
  return h;
}

export interface JupQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: any[];
  [k: string]: any;
}

/** Quote to receive exactly `outAtomic` of `outputMint` by spending `inputMint`. */
export async function quoteExactOut(inputMint: string, outputMint: string, outAtomic: bigint, slippageBps = 100): Promise<JupQuote> {
  const url =
    `${BASE}/quote?inputMint=${inputMint}&outputMint=${outputMint}` +
    `&amount=${outAtomic.toString()}&swapMode=ExactOut&slippageBps=${slippageBps}&restrictIntermediateTokens=true`;
  const res = await fetch(url, { headers: headers(), cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error || !json.inAmount) {
    throw new Error(json.error || json.errorCode || `No swap route found (${res.status})`);
  }
  return json as JupQuote;
}

export interface JupInstruction {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string; // base64
}

export interface JupSwapInstructions {
  computeBudgetInstructions: JupInstruction[];
  setupInstructions: JupInstruction[];
  swapInstruction: JupInstruction;
  cleanupInstruction?: JupInstruction | null;
  otherInstructions?: JupInstruction[];
  addressLookupTableAddresses: string[];
}

export async function getSwapInstructions(
  quote: JupQuote,
  userPublicKey: string,
  destinationTokenAccount: string,
): Promise<JupSwapInstructions> {
  const res = await fetch(`${BASE}/swap-instructions`, {
    method: 'POST',
    headers: headers(),
    cache: 'no-store',
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey,
      destinationTokenAccount,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: 'auto',
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error || !json.swapInstruction) {
    throw new Error(json.error || `Could not build the swap (${res.status})`);
  }
  return json as JupSwapInstructions;
}
