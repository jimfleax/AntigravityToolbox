import { describe, it, expect, vi } from "vitest";
import {
  parseCsrfTokenFromArgs,
  parsePortHintsFromArgs,
  parsePsOutput,
  parseWindowsProcessJson,
  parseLsofPorts,
  parseSsPorts,
  parseNetstatPorts,
  discoverLanguageServerInstances,
} from "../../src/services/usage/lsDiscovery.js";

describe("lsDiscovery", () => {
  describe("parseCsrfTokenFromArgs", () => {
    it("extracts space-separated, equals-separated, and quoted --csrf_token values", () => {
      expect(
        parseCsrfTokenFromArgs(
          "/opt/antigravity/language_server --https_server_port 44123 --csrf_token tok_abc-123 --standalone",
        ),
      ).toBe("tok_abc-123");

      expect(
        parseCsrfTokenFromArgs(
          "language_server.exe --csrf_token=tok_eq_456 --headless",
        ),
      ).toBe("tok_eq_456");

      expect(
        parseCsrfTokenFromArgs('language_server --csrf_token "tok_quoted_789"'),
      ).toBe("tok_quoted_789");

      expect(parseCsrfTokenFromArgs("agy --continue")).toBeNull();
    });
  });

  describe("parsePortHintsFromArgs", () => {
    it("extracts https and http port hints when provided", () => {
      expect(
        parsePortHintsFromArgs(
          "language_server --https_server_port 39100 --http_server_port=39101",
        ),
      ).toEqual({ httpsPortHint: 39100, httpPortHint: 39101 });

      expect(
        parsePortHintsFromArgs("language_server --https_server_port 0"),
      ).toEqual({ httpsPortHint: null, httpPortHint: null });
    });
  });

  describe("parsePsOutput", () => {
    it("extracts language_server processes with csrf_token and tracks unexposed agy CLI processes", () => {
      const psStdout = [
        "  10495 node vite",
        "  14568 agy",
        "  24100 /home/user/.local/share/Antigravity/resources/bin/language_server --standalone --override_ide_name antigravity --https_server_port 41234 --csrf_token secret-csrf-1",
        "  24999 /usr/lib/python/jedi_language_server",
      ].join("\n");

      const result = parsePsOutput(psStdout);
      expect(result.candidates).toEqual([
        {
          pid: 24100,
          csrfToken: "secret-csrf-1",
          httpsPortHint: 41234,
          httpPortHint: null,
          ideName: "antigravity",
          commandLine:
            "/home/user/.local/share/Antigravity/resources/bin/language_server --standalone --override_ide_name antigravity --https_server_port 41234 --csrf_token secret-csrf-1",
        },
      ]);
      expect(result.unexposedCliPids).toEqual([14568]);
    });
  });

  describe("parseWindowsProcessJson", () => {
    it("parses single-object and array outputs from Get-CimInstance", () => {
      const single = JSON.stringify({
        ProcessId: 8812,
        Name: "language_server_windows_x64.exe",
        CommandLine:
          '"C:\\Antigravity\\language_server_windows_x64.exe" --csrf_token win-tok-99 --https_server_port 51234',
      });
      expect(parseWindowsProcessJson(single).candidates).toEqual([
        {
          pid: 8812,
          csrfToken: "win-tok-99",
          httpsPortHint: 51234,
          httpPortHint: null,
          ideName: "antigravity",
          commandLine:
            '"C:\\Antigravity\\language_server_windows_x64.exe" --csrf_token win-tok-99 --https_server_port 51234',
        },
      ]);

      expect(parseWindowsProcessJson("").candidates).toEqual([]);
    });
  });

  describe("port parsers", () => {
    it("parses lsof listening localhost TCP ports", () => {
      const lsofOut = [
        "COMMAND     PID USER FD TYPE DEVICE SIZE/OFF NODE NAME",
        "language_ 24100 user 12u IPv4 78180 0t0 TCP 127.0.0.1:41234 (LISTEN)",
        "language_ 24100 user 14u IPv6 78185 0t0 TCP [::1]:41235 (LISTEN)",
        "language_ 24100 user 15u IPv4 78186 0t0 TCP 127.0.0.1:41234 (LISTEN)",
      ].join("\n");

      expect(parseLsofPorts(lsofOut)).toEqual([41234, 41235]);
    });

    it("parses ss listening localhost TCP ports filtered by PID", () => {
      const ssOut = [
        "State Recv-Q Send-Q Local Address:Port Peer Address:Port Process",
        'LISTEN 0 128 127.0.0.1:38349 0.0.0.0:* users:(("language_server",pid=24100,fd=12))',
        'LISTEN 0 128 127.0.0.1:33581 0.0.0.0:* users:(("other",pid=99999,fd=12))',
      ].join("\n");

      expect(parseSsPorts(ssOut, 24100)).toEqual([38349]);
    });

    it("parses Windows netstat -ano listening localhost TCP ports filtered by PID", () => {
      const netstatOut = [
        "  TCP    127.0.0.1:51234        0.0.0.0:0              LISTENING       8812",
        "  TCP    [::1]:51235            [::]:0                 LISTENING       8812",
        "  TCP    127.0.0.1:9999         0.0.0.0:0              LISTENING       1111",
      ].join("\n");

      expect(parseNetstatPorts(netstatOut, 8812)).toEqual([51234, 51235]);
    });
  });

  describe("discoverLanguageServerInstances", () => {
    it("discovers Linux/macOS language_server PID, csrfToken, and ports via execFile", async () => {
      const execFileFn = vi.fn(async (cmd, args) => {
        if (cmd === "ps") {
          return {
            stdout:
              "24100 /home/user/.local/share/Antigravity/resources/bin/language_server --override_ide_name antigravity --https_server_port 41234 --csrf_token tok-live-1\n",
            stderr: "",
          };
        }
        if (cmd === "lsof") {
          expect(args).toContain("24100");
          return {
            stdout:
              "language_ 24100 user 12u IPv4 1 0t0 TCP 127.0.0.1:41234 (LISTEN)\n",
            stderr: "",
          };
        }
        throw new Error(`Unexpected cmd ${cmd}`);
      });

      const res = await discoverLanguageServerInstances({
        platform: "linux",
        execFileFn,
      });

      expect(res.instances).toEqual([
        {
          pid: 24100,
          csrfToken: "tok-live-1",
          ports: [41234],
          httpsPortHint: 41234,
          httpPortHint: null,
          ideName: "antigravity",
        },
      ]);
      expect(res.diagnostics.processFound).toBe(true);
    });

    it("reports unexposedCliRunning when only agy CLI without --csrf_token is running", async () => {
      const execFileFn = vi.fn(async (cmd) => {
        if (cmd === "ps") {
          return { stdout: "14568 agy\n", stderr: "" };
        }
        return { stdout: "", stderr: "" };
      });

      const res = await discoverLanguageServerInstances({
        platform: "linux",
        execFileFn,
      });

      expect(res.instances).toEqual([]);
      expect(res.diagnostics.processFound).toBe(false);
      expect(res.diagnostics.unexposedCliRunning).toBe(true);
    });
  });
});
