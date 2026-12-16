declare module 'snarkjs' {
  export const groth16: {
    fullProve: (
      input: Record<string, string | string[] | number | number[]>,
      wasmFile: string,
      zkeyFile: string
    ) => Promise<{ proof: Record<string, unknown>; publicSignals: string[] }>;
    verify: (
      vKey: Record<string, unknown>,
      publicSignals: string[],
      proof: Record<string, unknown>
    ) => Promise<boolean>;
    exportSolidityCallData: (
      proof: Record<string, unknown>,
      publicSignals: string[]
    ) => Promise<string>;
  };
}
