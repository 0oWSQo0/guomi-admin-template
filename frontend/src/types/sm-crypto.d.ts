declare module 'sm-crypto' {
  export const sm2: {
    generateKeyPairHex(): { publicKey: string; privateKey: string }
    doEncrypt(msg: string | number[], publicKey: string, cipherMode?: number): string
    doDecrypt(encryptData: string, privateKey: string, cipherMode?: number): string
    compressPublicKeyHex(publicKey: string): string
  }
  export const sm3: {
    (input: string | number[]): string
  }
}
