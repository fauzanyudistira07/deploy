import crypto from "node:crypto";

export class SecretManager {
  constructor(private readonly secretKey: string) {}

  encrypt(value: string) {
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(this.secretKey, "internal-deployer", 32);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([iv, authTag, encrypted]).toString("base64");
  }

  decrypt(payload: string) {
    const raw = Buffer.from(payload, "base64");
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const key = crypto.scryptSync(this.secretKey, "internal-deployer", 32);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }

  mask(value: string) {
    return value.length === 0 ? "" : "********";
  }
}
