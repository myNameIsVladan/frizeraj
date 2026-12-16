import { describe, expect, it } from "vitest";
import { contactLinks, fill, intlPhone, MESSAGES } from "./contact";

describe("javljanje mušteriji", () => {
  it("crnogorski brojevi dobijaju pozivni 382", () => {
    expect(intlPhone("067 123 456")).toBe("38267123456");
    expect(intlPhone("67123456")).toBe("38267123456");
    expect(intlPhone("+382 67 123 456")).toBe("38267123456");
    expect(intlPhone("00382 67 123 456")).toBe("38267123456");
    expect(intlPhone("+49 151 2345 6789")).toBe("4915123456789");
  });
  it("neispravan ili prazan broj nema linkove za telefon", () => {
    expect(intlPhone("12")).toBeNull();
    expect(intlPhone(null)).toBeNull();
    expect(contactLinks({ name: "A", phone: null, email: null }, "x")).toEqual([]);
  });
  it("linkovi sa kodiranom porukom i mejl samo ako postoji", () => {
    const l = contactLinks({ name: "Ana", phone: "067 123 456", email: "ana@test.me" }, "Zdravo, ćao & hvala");
    expect(l.map((x) => x.key)).toEqual(["call", "sms", "whatsapp", "viber", "mail"]);
    expect(l.find((x) => x.key === "whatsapp")!.href).toBe("https://wa.me/38267123456?text=Zdravo%2C%20%C4%87ao%20%26%20hvala");
    expect(l.find((x) => x.key === "call")!.href).toBe("tel:+38267123456");
  });
  it("poruka se popunjava imenom i vremenom", () => {
    const m = fill(MESSAGES.cancel("Frizeraj", "Bolestan sam"), { name: "Marko Marković", when: "petak 18.12. u 16:30" });
    expect(m).toContain("Zdravo Marko,");
    expect(m).toContain("petak 18.12. u 16:30");
    expect(m).toContain("Bolestan sam.");
  });
});
