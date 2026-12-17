export const config = { maxDuration: 60 };

const CLASSES_BASEPARTS = new Set([
  "Part", "WedgePart", "CornerWedgePart", "TrussPart",
  "SpawnLocation", "MeshPart", "Seat", "VehicleSeat"
]);

const CLASSES_SCRIPT = new Set(["Script", "LocalScript", "ModuleScript"]);

// Só ficam de fora classes que não dá para recriar por XML sem dados binários
// ou que são do runtime/Studio. Qualquer outra classe é publicada.
const CLASSES_BLOQUEADAS = new Set([
  "Terrain", "Camera", "Player", "Players",
  "UnionOperation", "PartOperation", "NegateOperation", "IntersectOperation",
  "SelectionBox", "SelectionSphere", "Handles", "ArcHandles",
]);

// Pastas do sandbox que no jogo real são classes próprias
const ESPECIAIS_STARTER_PLAYER = {
  StarterPlayerScripts: "StarterPlayerScripts",
  StarterCharacterScripts: "StarterCharacterScripts",
};

// Serviços (além do Workspace) cujos filhos são publicados
const SERVICOS_EXTRAS = [
  "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService",
  "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "Teams",
];



const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize", "LightEmission", "StarCount"]);
const CONTENT = new Set([
  "MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon",
  "SkyboxBk", "SkyboxDn", "SkyboxFt", "SkyboxLf", "SkyboxRt", "SkyboxUp",
  "SunTextureId", "MoonTextureId",
]);

// Tudo que pertence ao próprio Studio (e não ao mapa do jogador) fica de fora
const ehDoStudio = (obj) => {
  const nome = String(obj.Nome || "");
  const props = obj.Propriedades || {};
  return (
    !!props["@StudioFusionSistema"] ||
    !!props["@StudioFusionIgnore"] ||
    nome.startsWith("StudioFusion") ||
    nome.startsWith("Sandbox_") ||
    nome === "FlyFocus" ||
    nome === "FlyCameraFocus"
  );
};

const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

const esc = (s) =>
  String(s)
    .replace(CONTROLES, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const cdata = (s) => String(s).replace(CONTROLES, "").replace(/]]>/g, "]]]]><![CDATA[>");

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
  let totalItens = 0;
  let totalScripts = 0;
  const ignoradas = {};
  const novoId = () => "RBX" + (++contador);

  const processarPropriedades = (obj, classe) => {
    let p = `<string name="Name">${esc(obj.Nome || classe)}</string>`;
    const props = obj.Propriedades || {};
    const ehBasePart = CLASSES_BASEPARTS.has(classe) || (Array.isArray(obj.Position) && Array.isArray(obj.Size));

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
      if (nome.startsWith("@") || !v) continue;
      // Nas BaseParts essas três já foram escritas acima
      if (ehBasePart && (nome === "CFrame" || nome === "Color" || nome === "Size"
        || nome === "Anchored" || nome === "BrickColor" || nome === "Color3uint8")) continue;

      switch (v.Tipo) {
        case "Valor": {
          const x = v.Valor;
          if (typeof x === "boolean") {
            p += `<bool name="${nome}">${x === true}</bool>`;
          } else if (typeof x === "string") {
            if (v.Conteudo === true || CONTENT.has(nome)) {
              if (x) p += `<Content name="${nome}"><url>${esc(x)}</url></Content>`;
            } else {
              p += `<string name="${nome}">${esc(x)}</string>`;
            }
          } else if (typeof x === "number") {
            const tn = v.TipoNum;
            if (tn === "int64") {
              p += `<int64 name="${nome}">${Math.round(n(x))}</int64>`;
            } else if (tn === "double") {
              p += `<double name="${nome}">${n(x)}</double>`;
            } else if (tn === "int" || (!tn && (INTS.has(nome) || (nome === "Value" && classe === "IntValue")))) {
              p += `<int name="${nome}">${Math.round(n(x))}</int>`;
            } else {
              p += `<float name="${nome}">${n(x)}</float>`;
            }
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
        case "UDim":
          p += `<UDim name="${nome}"><S>${n(v.Scale)}</S><O>${n(v.Offset)}</O></UDim>`;
          break;
        case "BrickColor":
          p += `<int name="${nome}">${Math.round(n(v.Valor))}</int>`;
          break;
        case "NumberRange":
          p += `<NumberRange name="${nome}">${n(v.Min)} ${n(v.Max)} </NumberRange>`;
          break;
        case "NumberSequence":
          if (Array.isArray(v.Pontos)) {
            p += `<NumberSequence name="${nome}">${v.Pontos.map((k) => `${n(k[0])} ${n(k[1])} ${n(k[2])} `).join("")}</NumberSequence>`;
          }
          break;
        case "ColorSequence":
          if (Array.isArray(v.Pontos)) {
            p += `<ColorSequence name="${nome}">${v.Pontos.map((k) => `${n(k[0])} ${n(k[1])} ${n(k[2])} ${n(k[3])} 0 `).join("")}</ColorSequence>`;
          }
          break;
        case "Rect":
          p += `<Rect2D name="${nome}"><min><X>${n(v.MinX)}</X><Y>${n(v.MinY)}</Y></min><max><X>${n(v.MaxX)}</X><Y>${n(v.MaxY)}</Y></max></Rect2D>`;
          break;
        case "CFrame":
          if (Array.isArray(v.Componentes) && v.Componentes.length === 12) {
            p += cframeXml(nome, v.Componentes);
          }
          break;
      }
    }

    // Código dos scripts
    if (CLASSES_SCRIPT.has(classe)) {
      totalScripts++;
      p += `<ProtectedString name="Source"><![CDATA[${cdata(obj.Source || "")}]]></ProtectedString>`;
    }

    return p;
  };

  const converterItem = (obj, ctx = {}) => {
    if (!obj || typeof obj !== "object") return "";
    if (ehDoStudio(obj)) return "";

    let classe = obj.Classe || "Part";
    if (ctx.paiEhStarterPlayer && ESPECIAIS_STARTER_PLAYER[obj.Nome]) {
      classe = ESPECIAIS_STARTER_PLAYER[obj.Nome];
    }

    if (CLASSES_BLOQUEADAS.has(classe)) {
      ignoradas[classe] = (ignoradas[classe] || 0) + 1;
      return "";
    }

    totalItens++;
    const filhosXml = (obj.Filhos || []).map((f) => converterItem(f)).join("");
    return `<Item class="${esc(classe)}" referent="${novoId()}"><Properties>${processarPropriedades(obj, classe)}</Properties>${filhosXml}</Item>`;
  };

  // ---------- Workspace ----------
  const workspaceObj = dadosServicos.Workspace || { Filhos: [] };
  let baseplateJaAdicionada = false;

  const filhosLimpos = (workspaceObj.Filhos || []).filter((item) => {
    if (item.Nome === "Baseplate") {
      if (baseplateJaAdicionada) return false;
      baseplateJaAdicionada = true;
    }
    return true;
  });

  const propsWorkspace = {};
  for (const [nome, v] of Object.entries(workspaceObj.Propriedades || {})) {
    if (nome !== "Name" && nome !== "FilteringEnabled") propsWorkspace[nome] = v;
  }
  const workspaceProps = processarPropriedades({ Nome: "Workspace", Propriedades: propsWorkspace }, "Workspace");

  const partsXml = filhosLimpos.map((f) => converterItem(f)).join("\n");

  // ---------- Lighting (propriedades + filhos) ----------
  const lightingObj = dadosServicos.Lighting || { Filhos: [] };
  const propsLighting = {};
  for (const [nome, v] of Object.entries(lightingObj.Propriedades || {})) {
    if (nome !== "Name") propsLighting[nome] = v;
  }
  const lightingProps = processarPropriedades({ Nome: "Lighting", Propriedades: propsLighting }, "Lighting");
  const lightingXml = (lightingObj.Filhos || []).map((f) => converterItem(f)).join("\n");

  // ---------- Demais serviços ----------
  const servicosXml = SERVICOS_EXTRAS.map((nome) => {
    const s = dadosServicos[nome] || { Filhos: [] };
    const ctx = { paiEhStarterPlayer: nome === "StarterPlayer" };
    const filhos = (s.Filhos || []).map((f) => converterItem(f, ctx)).join("\n");
    return `<Item class="${nome}" referent="${novoId()}"><Properties><string name="Name">${nome}</string></Properties>${filhos}</Item>`;
  }).join("\n");

  const xmlCompleto = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<External>null</External>
<External>nil</External>
<Item class="Workspace" referent="${novoId()}">
<Properties>
${workspaceProps}
<bool name="FilteringEnabled">true</bool>
</Properties>
${partsXml}
</Item>
<Item class="Lighting" referent="${novoId()}">
<Properties>
${lightingProps}
</Properties>
${lightingXml}
</Item>
${servicosXml}
</roblox>`;

  return { xml: xmlCompleto, totalParts, totalItens, totalScripts, ignoradas };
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

export { gerarXmlCompleto };

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(200).json({ status: "online", modo: "Editor Completo de Peças" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (!dados || typeof dados !== "object") {
      return res.status(400).json({ status: "erro", erro: "Body vazio ou inválido." });
    }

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

    const { xml, totalParts, totalItens, totalScripts, ignoradas } = gerarXmlCompleto(servicos);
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
      itensPublicados: totalItens,
      scriptsPublicados: totalScripts,
      classesIgnoradas: ignoradas,
      tamanhoXML: xml.length,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e.message || e) });
  }
}
