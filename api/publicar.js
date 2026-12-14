export const config = { maxDuration: 60 };

// Classes físicas e pastas permitidas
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

const cframeXml = (nome, c) =>
  `<CoordinateFrame name="${nome}"><X>${n(c[0])}</X><Y>${n(c[1])}</Y><Z>${n(c[2])}</Z>` +
  `<R00>${n(c[3])}</R00><R01>${n(c[4])}</R01><R02>${n(c[5])}</R02>` +
  `<R10>${n(c[6])}</R10><R11>${n(c[7])}</R11><R12>${n(c[8])}</R12>` +
  `<R20>${n(c[9])}</R20><R21>${n(c[10])}</R21><R22>${n(c[11])}</R22></CoordinateFrame>`;

function gerarXmlApenasParts(dadosServicos) {
  let contador = 0;
  let totalParts = 0;
  const novoId = () => "RBX" + (++contador);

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

      // Cor (Color3 RGB)
      const [r, g, b] = obj.Color || [0.64, 0.64, 0.64];
      p += `<Color3 name="Color"><R>${n(r)}</R><G>${n(g)}</G><B>${n(b)}</B></Color3>`;

      // Propriedades físicas
      const ancorado = props.Anchored ? props.Anchored.Valor === true : true;
      p += `<bool name="Anchored">${ancorado}</bool>`;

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

  // Pega as peças do Workspace
  const workspaceObj = dadosServicos.Workspace || { Filhos: [] };
  const partsXml = (workspaceObj.Filhos || []).map(converterItem).join("\n");

  const xmlCompleto = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<External>null</External>
<External>nil</External>
<Item class="Workspace" referent="${novoId()}">
<Properties>
<string name="Name">Workspace</string>
<bool name="FilteringEnabled">true</bool>
</Properties>
${partsXml}
</Item>
<Item class="Lighting" referent="${novoId()}"><Properties><string name="Name">Lighting</string></Properties></Item>
<Item class="ReplicatedStorage" referent="${novoId()}"><Properties><string name="Name">ReplicatedStorage</string></Properties></Item>
<Item class="ServerScriptService" referent="${novoId()}"><Properties><string name="Name">ServerScriptService</string></Properties></Item>
<Item class="ServerStorage" referent="${novoId()}"><Properties><string name="Name">ServerStorage</string></Properties></Item>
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
      "Content-Type": "application/xml",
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
    return res.status(200).json({ status: "online", modo: "Apenas Parts Oficial" });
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
