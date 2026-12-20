import { describe, expect, it, vi } from "vitest";
import {
  createStockImageProvider,
  findStockOrGenerate,
  MockStockProvider,
  stockQueryFor,
  type StockImageProvider,
} from "./stock";
import { MockImageProvider } from "./images";

describe("stockQueryFor", () => {
  it("traduit les sujets français courants en requêtes photo anglaises", () => {
    expect(stockQueryFor("Gestion du stress")).toContain("stress");
    expect(stockQueryFor("Troubles du sommeil")).toContain("sleep");
    expect(stockQueryFor("Douleurs de dos au bureau")).toContain("back pain");
    expect(stockQueryFor("Accompagnement de la grossesse")).toContain("pregnancy");
    expect(stockQueryFor("Arrêt du tabac")).toContain("freedom");
  });

  it("utilise la profession en renfort du sujet", () => {
    expect(stockQueryFor("Première séance", "Réflexologue")).toContain("reflexology");
  });

  it("le sujet décide avant le métier", () => {
    expect(stockQueryFor("Jambes lourdes le soir : une routine courte", "Ostéopathe")).toContain("legs");
    expect(stockQueryFor("Jambes lourdes le soir : une routine courte", "Praticienne en massage")).toContain("legs");
    expect(stockQueryFor("Tensions dans la nuque devant l'écran", "Masseuse")).toContain("neck");
    expect(stockQueryFor("Soulager une migraine", "Réflexologue")).toContain("headache");
  });

  it("ne confond pas un mot avec un autre qui le contient", () => {
    // « démarche » n'est pas « marche », « ados » n'est pas « dos », « semaine » ne parle pas de mains
    expect(stockQueryFor("Une démarche globale")).toBe("wellness serenity nature soft light");
    expect(stockQueryFor("Le quotidien des ados")).toBe("wellness serenity nature soft light");
    expect(stockQueryFor("Trois idées pour la semaine")).toBe("wellness serenity nature soft light");
  });

  it("repli générique bien-être pour un sujet inconnu", () => {
    expect(stockQueryFor("Sujet totalement inédit")).toBe("wellness serenity nature soft light");
  });
});

describe("MockStockProvider", () => {
  it("renvoie un SVG data URI déterministe", async () => {
    const provider = new MockStockProvider();
    const a = await provider.find({ query: "peaceful sleep", width: 1024, height: 576 });
    const b = await provider.find({ query: "peaceful sleep", width: 1024, height: 576 });
    expect(a?.url).toMatch(/^data:image\/svg\+xml/);
    expect(a?.url).toBe(b?.url);
    expect(a?.provider).toBe("mock");
  });

  it("varie selon la graine", async () => {
    const provider = new MockStockProvider();
    const a = await provider.find({ query: "calm", width: 640, height: 480, seed: "page-1" });
    const b = await provider.find({ query: "calm", width: 640, height: 480, seed: "page-2" });
    expect(a?.url).not.toBe(b?.url);
  });
});

describe("PexelsStockProvider", () => {
  const photos = Array.from({ length: 10 }, (_, i) => ({ src: { original: `https://images.pexels.com/photos/${i}/p.jpeg` } }));

  it("tire la photo parmi les premiers résultats quand `pool` est donné", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ photos }), { status: 200 }));
    const provider = createStockImageProvider({ PEXELS_API_KEY: "k" } as NodeJS.ProcessEnv);
    const picked = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const found = await provider.find({ query: "legs", width: 1088, height: 1360, seed: `graine-${i}`, pool: 4 });
      picked.add(found!.url.match(/photos\/(\d+)\//)![1]!);
    }
    expect([...picked].every((rank) => Number(rank) < 4)).toBe(true);
    expect(picked.size).toBeGreaterThan(1);
    expect(fetchMock).toHaveBeenCalled();
    fetchMock.mockRestore();
  });
});

describe("createStockImageProvider", () => {
  it("mock sans clé, pexels avec clé, mock forcé par STOCK_IMAGE_PROVIDER", () => {
    expect(createStockImageProvider({} as NodeJS.ProcessEnv).mode).toBe("mock");
    expect(createStockImageProvider({ PEXELS_API_KEY: "k" } as NodeJS.ProcessEnv).mode).toBe("pexels");
    expect(
      createStockImageProvider({ PEXELS_API_KEY: "k", STOCK_IMAGE_PROVIDER: "mock" } as NodeJS.ProcessEnv).mode,
    ).toBe("mock");
  });
});

describe("findStockOrGenerate", () => {
  const failing: StockImageProvider = {
    mode: "pexels",
    find: async () => {
      throw new Error("réseau indisponible");
    },
  };
  const empty: StockImageProvider = { mode: "pexels", find: async () => null };

  it("photo de banque quand disponible (aiGenerated=false)", async () => {
    const image = await findStockOrGenerate(new MockStockProvider(), new MockImageProvider(), {
      query: "calm nature",
      subject: "Sujet",
      width: 640,
      height: 480,
    });
    expect(image?.aiGenerated).toBe(false);
    expect(image?.url).toMatch(/^data:image\/svg\+xml/);
  });

  it("repli IA quand la banque échoue ou ne trouve rien", async () => {
    for (const provider of [failing, empty]) {
      const image = await findStockOrGenerate(provider, new MockImageProvider(), {
        query: "calm nature",
        subject: "Sujet",
        width: 640,
        height: 480,
      });
      expect(image?.aiGenerated).toBe(true);
      expect(image?.url).toMatch(/^data:image\/svg\+xml/);
    }
  });
});
