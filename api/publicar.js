export const config = {
  maxDuration: 60,
  api: {
    bodyParser: { sizeLimit: "30mb" },
  },
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(200).json({ status: "online", modo: "somente-parts" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    let { UniverseId, PlaceId, ApiKey, Nome } = dados || {};

    if (!UniverseId || !PlaceId || !ApiKey) {
      return res.status(400).json({ status: "erro", detalhes: "Faltou UniverseId, PlaceId ou ApiKey." });
    }

    UniverseId = String(UniverseId).trim();
    PlaceId = String(PlaceId).trim();
    ApiKey = String(ApiKey).trim();

    // 1. Varre todo o JSON e extrai SOMENTE as Parts
    const listaParts = [];
    function extrairParts(item) {
      if (!item) return;
      if (Array.isArray(item)) {
        item.forEach(extrairParts);
        return;
      }
      if (typeof item === "object") {
        // Se possui Position e Size, é uma peça/bloco
        if (Array.isArray(item.Position) && Array.isArray(item.Size)) {
          listaParts.push(item);
        }
        if (item.Filhos) extrairParts(item.Filhos);
        if (item.Servicos) extrairParts(item.Servicos);
      }
    }
    extrairParts(dados);

    // Funções auxiliares para gerar o XML puro
    const esc = (s) => String(s || "").replace(/[<>&"']/g, "");
    const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const c255 = (v) => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 255);
    const packColor = (r, g, b) => ((255 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)) >>> 0;

    let idContador = 10;

    // 2. Transforma cada Part em XML nativo do Roblox
    const partsXml = listaParts
      .map((p) => {
        idContador++;
        const nome = esc(p.Nome || "Part");
        const [px, py, pz] = p.Position || [0, 5, 0];
        const [sx, sy, sz] = p.Size || [4, 1, 2];
        const [r, g, b] = p.Color || [0.65, 0.65, 0.65];
        
        const comps = p.Propriedades?.CFrame?.Componentes;
        const c = Array.isArray(comps) && comps.length === 12
          ? comps
          : [px, py, pz, 1, 0, 0, 0, 1, 0, 0, 0, 1];

        return `<Item class="Part" referent="RBX${idContador}">
  <Properties>
    <string name="Name">${nome}</string>
    <CoordinateFrame name="CFrame">
      <X>${n(c[0])}</X><Y>${n(c[1])}</Y><Z>${n(c[2])}</Z>
      <R00>${n(c[3])}</R00><R01>${n(c[4])}</R01><R02>${n(c[5])}</R02>
      <R10>${n(c[6])}</R10><R11>${n(c[7])}</R11><R12>${n(c[8])}</R12>
      <R20>${n(c[9])}</R20><R21>${n(c[10])}</R21><R22>${n(c[11])}</R22>
    </CoordinateFrame>
    <Vector3 name="size"><X>${n(sx)}</X><Y>${n(sy)}</Y><Z>${n(sz)}</Z></Vector3>
    <Color3uint8 name="Color3uint8">${packColor(r, g, b)}</Color3uint8>
    <bool name="Anchored">true</bool>
    <bool name="CanCollide">true</bool>
  </Properties>
</Item>`;
      })
      .join("\n");

    // 3. XML ultra-enxuto (Roblox aceita instantaneamente)
    const xmlRoblox = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <Meta name="ExplicitAutoJoints">true</Meta>
  <Item class="Workspace" referent="RBX0">
    <Properties>
      <string name="Name">Workspace</string>
    </Properties>
    ${partsXml}
  </Item>
</roblox>`;

    // 4. Envia para a Open Cloud
    const url = `https://apis.roblox.com/universes/v1/${UniverseId}/places/${PlaceId}/versions?versionType=Published`;
    const rRoblox = await fetch(url, {
      method: "POST",
      headers: {
        "x-api-key": ApiKey,
        "Content-Type": "application/xml",
      },
      body: xmlRoblox,
    });

    const respostaTexto = await rRoblox.text();

    if (!rRoblox.ok) {
      return res.status(rRoblox.status).json({
        status: "erro_roblox",
        codigoHttp: rRoblox.status,
        detalheRoblox: respostaTexto,
      });
    }

    return res.status(200).json({
      status: "publicado",
      nome: Nome || "sem-nome",
      totalParts: listaParts.length,
      respostaRoblox: respostaTexto,
    });
  } catch (err) {
    return res.status(500).json({ status: "erro_interno", erro: String(err.message || err) });
  }
}
