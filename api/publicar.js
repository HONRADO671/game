export const config = { maxDuration: 60 };

// Apenas classes de construção/peças físicas e organizadores
const CLASSES_PERMITIDAS = new Set([
  "Part",
  "WedgePart",
  "CornerWedgePart",
  "TrussPart",
  "SpawnLocation",
  "Model",
  "Folder"
]);

const esc = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const c255 = (v) => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255);
const packColor = (r, g, b) => ((255 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)) >>> 0;

const cframeXml = (nome, c) =>
  `<CoordinateFrame name="${nome}"><X>${n(c[0])}</X><Y>${n(c[1])}</Y><Z>${n(c[2])}</Z>` +
  `<R00>${n(c[3])}</R00><R01>${n(c[4])}</R01><R02>${n(c[5])}</R02>` +
  `<R10>${n(c[6])}</R10><R11>${n(c[7])}</R11><R12>${n(c[8])}</R12>` +
  `<R20>${n(c[9])}</R20><R21>${n(c[10])}</R21><R22>${n(c[11])}</R22></CoordinateFrame>`;

function gerarXmlApenasParts(dadosServicos) {
  let contador = 10;
  let totalParts = 0;
  const novoId = () => "RBX" + (++contador);

  // Processa as propriedades exclusivas de peças
  const processarPart = (obj, classe) => {
    let p = `<string name="Name">${esc(obj.Nome || classe)}</string>`;
    const props = obj.Propriedades || {};

    if (classe !== "Folder" && classe !== "Model") {
      totalParts++;
      
      // Posição / CFrame
      const px = obj.Position ? obj.Position[0] : 0;
      const py = obj.Position ? obj.Position[1] : 0;
      const pz = obj.Position ? obj.Position[2] : 0;
      const comps = props.CFrame && props.CFrame.Componentes;
      p += cframeXml(
        "CFrame",
        Array.isArray(comps) && comps.length === 12 ? comps : [px, py, pz, 1, 0, 0, 0, 1, 0, 0, 0, 1]
      );

      // Tamanho (Size)
      const sx = obj.Size ? obj.Size[0] : 4;
      const sy = obj.Size ? obj.Size[1] : 1.2;
      const sz = obj.Size ? obj.Size[2] : 2;
      p += `<Vector3 name="size"><X>${n(sx)}</X><Y>${n(sy)}</Y><Z>${n(sz)}</Z></Vector3>`;

      // Cor (Color3uint8)
      const [r, g, b] = obj.Color || [0.64, 0.64, 0.64];
      p += `<Color3uint8 name="Color3uint8">${packColor(r, g, b)}</Color3uint8>`;

      // Propriedades Físicas Básicas
      if (props.Anchored) p += `<bool name="Anchored">${props.Anchored.Valor === true}</bool>`;
      else p += `<bool name="Anchored">true</bool>`;

      if (props.CanCollide) p += `<bool name="CanCollide">${props.CanCollide.Valor === true}</bool>`;
      if (props.Transparency) p += `<float name="Transparency">${n(props.Transparency.Valor)}</float>`;
      if (props.Reflectance) p += `<float name="Reflectance">${n(props.Reflectance.Valor)}</float>`;
      if (props.CastShadow) p += `<bool name="CastShadow">${props.CastShadow.Valor === true}</bool>`;
      if (props.Shape && props.Shape.Valor !== undefined) {
        p += `<token name="shape">${Math.round(n(props.Shape.Valor))}</token>`;
      }
      if (props.Material && props.Material.Valor !== undefined) {
        p += `<token name="Material">${Math.round(n(props.Material.Valor))}</token>`;
      }
    }

    return p;
  };

  const converterItem = (obj) => {
    if (!obj || typeof obj !== "object") return "";
    if (obj.Propriedades && obj.Propriedades["@StudioFusionSistema"]) return "";

    const classe = obj.Classe || "Part";
    if (!CLASSES_PERMITIDAS.has(classe)) return "";

    const filhosXml = (obj.Filhos || []).map(converterItem).join("");
    return `<Item class="${esc(classe)}" referent="${novoId()}"><Properties>${processarPart(obj, classe)}</Properties>${filhosXml}</Item>`;
  };

  // Pega apenas o que estiver no Workspace
  const workspaceObj = dadosServicos.Workspace || { Filhos: [] };
  const partsXml = (workspaceObj.Filhos || []).map(converterItem).join("\n");

  const xmlCompleto = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
<Item class="Workspace" referent="RBX_WORKSPACE">
  <Properties>
    <string name="Name">Workspace</string>
    <bool name="FilteringEnabled">true</bool>
  </Properties>
  <Item class="Terrain" referent="RBX_TERRAIN">
    <Properties>
      <string name="Name">Terrain</string>
      <BinaryString name="SmoothGrid">AQU=</BinaryString>
    </Properties>
  </Item>
${partsXml}
</Item>
<Item class="Lighting" referent="RBX_LIGHTING"><Properties><string name="Name">Lighting</string></Properties></Item>
<Item class="ReplicatedStorage" referent="RBX_RS"><Properties><string name="Name">ReplicatedStorage</string></Properties></Item>
<Item class="ServerScriptService" referent="RBX_SSS"><Properties><string name="Name">ServerScriptService</string></Properties></Item>
<Item class="ServerStorage" referent="RBX_SS"><Properties><string name="Name">ServerStorage</string></Properties></Item>
<Item class="StarterGui" referent="RBX_SGUI"><Properties><string name="Name">StarterGui</string></Properties></Item>
<Item class="StarterPack" referent="RBX_SPACK"><Properties><string name="Name">StarterPack</string></Properties></Item>
<Item class="StarterPlayer" referent="RBX_SPLAYER"><Properties><string name="Name">StarterPlayer</string></Properties></Item>
<Item class="Teams" referent="RBX_TEAMS"><Properties><string name="Name">Teams</string></Properties></Item>
</roblox>`;

  return { xml: xmlCompleto, totalParts };
}

async function publicarNoRoblox(universeId, placeId, apiKey, xml) {
  const url = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;
  const buffer = Buffer.from(xml, "utf-8");

  const r = await fetch(url, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/octet-stream",
      "Content-Length": String(buffer.byteLength),
    },
    body: buffer,
  });

  const texto = await r.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch (e) {
    json = null;
  }

  return { ok: r.ok, status: r.status, texto, json };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(200).json({ status: "online", modo: "Apenas Parts" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (!dados || typeof dados !== "object" || !dados.Servicos) {
      return res.status(400).json({ status: "erro", erro: "JSON do mapa inválido (faltou Servicos)" });
    }

    const placeId = String(dados.PlaceId || "");
    const universeId = String(dados.UniverseId || "");

    if (!/^\d+$/.test(placeId) || !/^\d+$/.test(universeId)) {
      return res.status(400).json({ status: "erro", erro: "PlaceId ou UniverseId inválidos." });
    }

    const apiKey = String(dados.ApiKey || "");
    if (apiKey.length < 10) {
      return res.status(400).json({ status: "erro", erro: "Faltou a ApiKey." });
    }

    const { xml, totalParts } = gerarXmlApenasParts(dados.Servicos);
    const envio = await publicarNoRoblox(universeId, placeId, apiKey, xml);

    if (!envio.ok) {
      return res.status(400).json({
        status: "erro_publicar",
        erro: envio.texto,
        httpRoblox: envio.status,
        parts: totalParts,
      });
    }

    return res.status(200).json({
      status: "publicado",
      nome: dados.Nome || "sem-nome",
      versaoRoblox: envio.json ? envio.json.versionNumber : "ok",
      partsPublicadas: totalParts,
      tamanhoXML: xml.length,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e.message || e) });
  }
          }
