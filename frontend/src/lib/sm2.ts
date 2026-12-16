import { sm2 } from 'sm-crypto'

import { api } from './api/endpoints'

/**
 * 前端敏感字段加密（NET-05 / BL-021）：
 * 登录、改密与数据库口令均使用服务端下发的 SM2 公钥加密后传输，
 * 请求体中不出现明文。密文格式：base64(C1C3C2)，与后端 gmssl 解密一致。
 */

let cachedKey: { publicKey: string; at: number } | null = null
const KEY_TTL = 5 * 60_000

function base64ToHex(base64: string) {
  const binary = atob(base64)
  let hex = ''
  for (let i = 0; i < binary.length; i += 1) {
    hex += binary.charCodeAt(i).toString(16).padStart(2, '0')
  }
  return hex
}

function hexToBase64(hex: string) {
  let binary = ''
  for (let i = 0; i < hex.length; i += 2) {
    binary += String.fromCharCode(Number.parseInt(hex.slice(i, i + 2), 16))
  }
  return btoa(binary)
}

export async function getTransportPublicKey(force = false): Promise<string> {
  if (!force && cachedKey && Date.now() - cachedKey.at < KEY_TTL) return cachedKey.publicKey
  const result = await api.auth.sm2PublicKey()
  if (!result.publicKey) throw new Error('服务端未返回 SM2 传输公钥')
  cachedKey = { publicKey: result.publicKey, at: Date.now() }
  return result.publicKey
}

export function primeTransportKey(publicKey: string) {
  if (publicKey) cachedKey = { publicKey, at: Date.now() }
}

export async function encryptTransport(plain: string): Promise<string> {
  const publicKey = await getTransportPublicKey()
  const hexKey = /^[0-9a-f]+$/i.test(publicKey) ? publicKey : base64ToHex(publicKey)
  // cipherMode = 1 → C1C3C2，与后端 sm2.Decrypt 保持一致
  const cipherHex = sm2.doEncrypt(plain, hexKey, 1)
  // sm-crypto 省略 C1 的未压缩点前缀 0x04，后端 gmsm 期望 04||X||Y||C3||C2
  const withPrefix = cipherHex.length === (64 + 32 + plain.length) * 2 ? `04${cipherHex}` : cipherHex
  return hexToBase64(withPrefix)
}

export function decryptForTest(cipherBase64: string, privateKeyHex: string) {
  return sm2.doDecrypt(base64ToHex(cipherBase64), privateKeyHex, 1)
}

/** 生成口令字段载荷：公钥不可用时按服务端策略决定是否允许明文（仅开发/测试） */
export async function passwordPayload(
  plain: string,
  allowPlaintext: boolean,
): Promise<{ passwordCipher: string } | { password: string }> {
  try {
    return { passwordCipher: await encryptTransport(plain) }
  } catch (error) {
    if (allowPlaintext) return { password: plain }
    throw error
  }
}
