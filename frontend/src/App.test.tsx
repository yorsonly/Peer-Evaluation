// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "./App";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PeerTrack sign-in screen", () => {
  it("loads the authentication mode from the API without showing hard-coded teammates", async () => {
    const fakeFetch = async (input: RequestInfo | URL): Promise<Response> => {
      const path = String(input);
      if (path === "/api/auth/csrf") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: "test-csrf-token" }),
        } as Response;
      }
      if (path === "/api/auth/mode") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ mode: "local" }),
        } as Response;
      }
      if (path === "/api/auth/me") {
        return {
          ok: false,
          status: 401,
          json: async () => ({ detail: "Authentication is required." }),
        } as Response;
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({ detail: "Not found." }),
      } as Response;
    };

    vi.stubGlobal("fetch", vi.fn(fakeFetch));
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Peer evaluation" })).toBeTruthy();
    expect(screen.getByLabelText(/Roster email/)).toBeTruthy();
    expect(screen.queryByText("Jordan Reyes")).toBeNull();
    expect(screen.queryByText("Alex Santos")).toBeNull();
  });
});
