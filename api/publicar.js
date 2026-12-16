export const config = { maxDuration: 60 };

// Classes visuais, físicas e estruturais permitidas
const CLASSES_BASEPARTS = new Set([
  "Part", "WedgePart", "CornerWedgePart", "TrussPart",
  "SpawnLocation", "MeshPart", "Seat", "VehicleSeat"
]);

const CLASSES_PERMITIDAS = new Set([
  ...CLASSES_BASEPARTS,
  "Model", "Folder", "Configuration",
  "Decal", "Texture", "SpecialMesh", "BlockMesh", "CylinderMesh",
  "PointLight", "SpotLight", "SurfaceLight", "ParticleEmitter",
  "Highlight", "Attachment", "WeldConstraint", "Sound"
]);

const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize", "LightEmission"]);
const CONTENT = new Set(["MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon"]);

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

function gerarXmlCompleto(dadosServicos) {
  let contador = 0;
  let totalParts = 0;
  const novoId = () => "RBX" + (++contador);

  const processarPropriedades = (obj, classe) => {
    let p = `<string name="Name">${esc(obj.Nome || classe)}</string>`;
    const props = obj.Propriedades || {};
    const ehBasePart = CLASSES_BASEPARTS.has(classe);

    if (ehBasePart) {
      totalParts++;

      const px = obj.Position ? obj.Position[0] : 0;
      const py = obj.Position ? obj.Position[1] : 0;
      const pz = obj.Position ? obj.Position[2] : 0;
      const comps = props.CFrame && props.CFrame.Componentes;
      p += cframeXml(
        "CFrame",
        Array.isArray(comps) && comps.length === 12 ? comps : [px, py, pz, 1, 0, 0, 0, 1, 0, 0, 0, 1]
      );

      const sx = obj.Size ? obj.Size[0] : 4;
      const sy = obj.Size ? obj.Size[1] : 1.2;
      const sz = obj.Size ? obj.Size[2] : 2;
      p += `<Vector3 name="size"><X>${n(sx)}</X><Y>${n(sy)}</Y><Z>${n(sz)}</Z></Vector3>`;

      const [r, g, b] = obj.Color || [0.64, 0.64, 0.64];
      p += `<Color3 name="Color"><R>${n(r)}</R><G>${n(g)}</G><B>${n(b)}</B></Color3>`;
      p += `<Color3uint8 name="Color3uint8">${packColor(r, g, b)}</Color3uint8>`;

      p += `<token name="TopSurface">0</token>`;
      p += `<token name="BottomSurface">0</token>`;
      p += `<token name="FrontSurface">0</token>`;
      p += `<token name="BackSurface">0</token>`;
      p += `<token name="LeftSurface">0</token>`;
      p += `<token name="RightSurface">0</token>`;

      const ancorado = props.Anchored ? props.Anchored.Valor === true : true;
      p += `<bool name="Anchored">${ancorado}</bool>`;
    }

    for (const [nome, v] of Object.entries(props)) {
      if (nome.startsWith("@") || !v || nome === "CFrame" || nome === "Color" || nome === "Size") continue;

      switch (v.Tipo) {
        case "Valor": {
          const x = v.Valor;
          if (typeof x === "boolean") {
            p += `<bool name="${nome}">${x === true}</bool>`;
          } else if (typeof x === "string") {
            if (CONTENT.has(nome)) {
              if (x) p += `<Content name="${nome}"><url>${esc(x)}</url></Content>`;
            } else {
              p += `<string name="${nome}">${esc(x)}</string>`;
            }
          } else if (typeof x === "number") {
            p += INTS.has(nome)
              ? `<int name="${nome}">${Math.round(n(x))}</int>`
              : `<float name="${nome}">${n(x)}</float>`;
          }
          break;
        }
        case "Enum":
          p += `<token name="${nome === "Shape" ? "shape" : nome}">${Math.round(n(v.Valor))}</token>`;
          break;
        case "Color3":
          p += `<Color3 name="${nome}"><R>${n(v.R)}</R><G>${n(v.G)}</G><B>${n(v.B)}</B></Color3>`;
          break;
        case "Vector3":
          p += `<Vector3 name="${nome}"><X>${n(v.X)}</X><Y>${n(v.Y)}</Y><Z>${n(v.Z)}</Z></Vector3>`;
          break;
        case "Vector2":
          p += `<Vector2 name="${nome}"><X>${n(v.X)}</X><Y>${n(v.Y)}</Y></Vector2>`;
          break;
        case "UDim2":
          p += `<UDim2 name="${nome}"><XS>${n(v.XScale)}</XS><XO>${n(v.XOffset)}</XO><YS>${n(v.YScale)}</YS><YO>${n(v.YOffset)}</YO></UDim2>`;
          break;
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
    return `<Item class="${esc(classe)}" referent="${novoId()}"><Properties>${processarPropriedades(obj, classe)}</Properties>${filhosXml}</Item>`;
  };

  const workspaceObj = dadosServicos.Workspace || { Filhos: [] };
  let baseplateJaAdicionada = false;

  const filhosLimpos = (workspaceObj.Filhos || []).filter((item) => {
    if (item.Nome === "Baseplate") {
      if (baseplateJaAdicionada) return false;
      baseplateJaAdicionada = true;
    }
    return true;
  });

  const partsXml = filhosLimpos.map(converterItem).join("\n");
  const lightingObj = dadosServicos.Lighting || { Filhos: [] };
  const lightingXml = (lightingObj.Filhos || []).map(converterItem).join("\n");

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
<Item class="Lighting" referent="${novoId()}">
<Properties>
<string name="Name">Lighting</string>
</Properties>
${lightingXml}
</Item>
<Item class="ReplicatedStorage" referent="${novoId()}"><Properties><string name="Name">ReplicatedStorage</string></Properties></Item>
<Item class="ServerScriptService" referent="${novoId()}"><Properties><string name="Name">ServerScriptService</string></Properties></Item>
<Item class="ServerStorage" referent="${novoId()}"><Properties><string name="Name">ServerStorage</string></Properties></Item>
<Item class="StarterGui" referent="${novoId()}"><Properties><string name="Name">StarterGui</string></Properties></Item>
<Item class="StarterPack" referent="${novoId()}"><Properties><string name="Name">StarterPack</string></Properties></Item>
<Item class="StarterPlayer" referent="${novoId()}"><Properties><string name="Name">StarterPlayer</string></Properties></Item>
<Item class="Teams" referent="${novoId()}"><Properties><string name="Name">Teams</string></Properties></Item>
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
    return res.status(200).json({ status: "online", modo: "Editor Completo de Peças" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (!dados || typeof dados !== "object") {
      return res.status(400).json({ status: "erro", erro: "Body vazio ou inválido." });
    }

    // aceita tanto PascalCase quanto camelCase
    const servicos = dados.Servicos || dados.servicos;
    if (!servicos) {
      return res.status(400).json({
        status: "erro",
        erro: "JSON do mapa inválido (faltou Servicos)",
        _chavesRecebidas: Object.keys(dados),
      });
    }

    const placeId = String(dados.PlaceId || dados.placeId || "");
    const universeId = String(dados.UniverseId || dados.universeId || "");

    if (!/^\d+$/.test(placeId) || !/^\d+$/.test(universeId)) {
      return res.status(400).json({
        status: "erro",
        erro: "PlaceId ou UniverseId inválidos.",
        _placeId: placeId,
        _universeId: universeId,
      });
    }

    const apiKey = String(dados.ApiKey || dados.apiKey || dados.apikey || "");
    if (apiKey.length < 10) {
      return res.status(400).json({
        status: "erro",
        erro: "Faltou a ApiKey.",
        _chavesRecebidas: Object.keys(dados),
      });
    }

    const { xml, totalParts } = gerarXmlCompleto(servicos);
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
      nome: dados.Nome || dados.nome || "sem-nome",
      versaoRoblox: envio.json ? envio.json.versionNumber : "ok",
      partsPublicadas: totalParts,
      tamanhoXML: xml.length,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e.message || e) });
  }
          }
