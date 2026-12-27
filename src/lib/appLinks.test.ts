import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const FILE = resolve(process.cwd(), "public/.well-known/assetlinks.json");

type Entry = {
  relation: string[];
  target: {
    namespace: string;
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
};

const entries = JSON.parse(readFileSync(FILE, "utf8")) as Entry[];
const packages = entries.map((entry) => entry.target.package_name);
const SHA256_FINGERPRINT = /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/;

describe("assetlinks.json", () => {
  it("lets every listed app handle every website link", () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.relation).toContain("delegate_permission/common.handle_all_urls");
      expect(entry.target.namespace).toBe("android_app");
      expect(entry.target.package_name).toMatch(/^[a-z0-9_]+(\.[a-z0-9_]+)+$/);
    }
  });

  it("lists only real SHA-256 certificate fingerprints, once per package", () => {
    expect(new Set(packages).size).toBe(packages.length);
    for (const entry of entries) {
      expect(entry.target.sha256_cert_fingerprints.length).toBeGreaterThan(0);
      for (const fingerprint of entry.target.sha256_cert_fingerprints) {
        expect(fingerprint).toMatch(SHA256_FINGERPRINT);
      }
    }
  });

  it("keeps both the Median wrapper and the Play package verified", () => {
    expect(packages).toContain("co.median.android.zpbdneo");
    expect(packages).toContain("com.loveworld.worship");
  });
});
