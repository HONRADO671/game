export const config = { maxDuration: 60 };

const SERVICOS = [
  "Workspace", "Lighting", "ReplicatedStorage", "ServerScriptService",
  "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "Teams",
];

const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize"]);
const CONTENT = new Set(["MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon"]);
const IGNORAR_CLASSES = new Set(["Camera", "Terrain", "Player", "PlayerGui", "Backpack", "PlayerScripts"]);
const SCRIPTS = new Set(["Script", "LocalScript", "ModuleScript"]);

const esc = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const n = (v) => (Number.isFinite(v) ? v : 0);
const c255 = (v) => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255);
const packColor = (r, g, b) => ((255 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)) >>> 0;

const cframeXml = (nome, c) =>
  `<CoordinateFrame name="${nome}"><X>${n(c[0])}</X><Y>${n(c[1])}</Y><Z>${n(c[2])}</Z>` +
  `<R00>${n(c[3])}</R00><R01>${n(c[4])}</R01><R02>${n(c[5])}</R02>` +
  `<R10>${n(c[6])}</R10><R11>${n(c[7])}</R11><R12>${n(c[8])}</R12>` +
  `<R20>${n(c[9])}</R20><R21>${n(c[10])}</R21><R22>${n(c[11])}</R22></CoordinateFrame>`;

function gerarXml(mapa) {
  let contador = 0;
  let totalItens = 0;
  const novoId = () => "RBX" + (++contador).toString(16).toUpperCase().padStart(32, "0");

  const propsXml = (obj, classe) => {
    let p = `<string name="Name">${esc(obj.Nome || "Item")}</string>`;
    const props = obj.Propriedades || {};
    const ehParte = Array.isArray(obj.Position) && Array.isArray(obj.Size);

    if (ehParte) {
      const [px, py, pz] = obj.Position;
      const [sx, sy, sz] = obj.Size;
      const [r, g, b] = obj.Color || [0.64, 0.64, 0.64];
      const comps = props.CFrame && props.CFrame.Componentes;

      p += cframeXml(
        "CFrame",
        Array.isArray(comps) && comps.length === 12 ? comps : [px, py, pz, 1, 0, 0, 0, 1, 0, 0, 0, 1]
      );
      p += `<Vector3 name="size"><X>${n(sx)}</X><Y>${n(sy)}</Y><Z>${n(sz)}</Z></Vector3>`;
      p += `<Color3uint8 name="Color3uint8">${packColor(r, g, b)}</Color3uint8>`;
    }

    for (const [nome, v] of Object.entries(props)) {
      if (nome.startsWith("@") || !v) continue;
      if (ehParte && nome === "CFrame") continue;

      switch (v.Tipo) {
        case "Valor": {
          const x = v.Valor;
          if (nome === "Value") {
            if (classe === "StringValue") p += `<string name="Value">${esc(x)}</string>`;
            else if (classe === "BoolValue") p += `<bool name="Value">${x === true}</bool>`;
            else if (classe === "IntValue") p += `<int64 name="Value">${Math.round(n(x))}</int64>`;
            else if (classe === "NumberValue") p += `<double name="Value">${n(x)}</double>`;
          } else if (typeof x === "boolean") {
            p += `<bool name="${nome}">${x}</bool>`;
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
        case "Vector2":
          p += `<Vector2 name="${nome}"><X>${n(v.X)}</X><Y>${n(v.Y)}</Y></Vector2>`;
          break;
        case "UDim2":
          p += `<UDim2 name="${nome}"><XS>${n(v.XScale)}</XS><XO>${n(v.XOffset)}</XO><YS>${n(v.YScale)}</YS><YO>${n(v.YOffset)}</YO></UDim2>`;
          break;
        case "CFrame":
          if (Array.isArray(v.Componentes) && v.Componentes.length === 12) {
            p += cframeXml(nome, v.Componentes);
          }
          break;
        default:
          break;
      }
    }

    if (SCRIPTS.has(classe)) {
      const fonte = String(obj.Source || "")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/\]\]>/g, "]]]]><![CDATA[>");
      p += `<ProtectedString name="Source"><![CDATA[${fonte}]]></ProtectedString>`;
    }

    return p;
  };

  const item = (obj, servicoPai, classeForcada) => {
    if (obj.Propriedades && obj.Propriedades["@StudioFusionSistema"]) return "";
    let classe = classeForcada || obj.Classe || "Folder";
    if (IGNORAR_CLASSES.has(classe)) return "";

    if (
      servicoPai === "StarterPlayer" &&
      classe === "Folder" &&
      (obj.Nome === "StarterPlayerScripts" || obj.Nome === "StarterCharacterScripts")
    ) {
      classe = obj.Nome;
    }

    totalItens++;
    const filhos = (obj.Filhos || []).map((f) => item(f, obj.Servico || null, null)).join("");
    return `<Item class="${esc(classe)}" referent="${novoId()}"><Properties>${propsXml(obj, classe)}</Properties>${filhos}</Item>`;
  };

  const servicosXml = SERVICOS
    .filter((nome) => mapa[nome] || nome === "Workspace")
    .map((nome) => item({ ...(mapa[nome] || {}), Nome: nome, Servico: nome }, null, nome))
    .join("\n");

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${servicosXml}
</roblox>`;

  return { xml, totalItens };
}

// Publica na Roblox via Open Cloud Universe API
async function publicarNoRoblox(universeId, placeId, apiKey, xml) {
  const url = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;

  const r = await fetch(url, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/xml",
    },
    body: xml,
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
    return res.status(200).json({ status: "online", servico: "Publicador Open Cloud" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (!dados || typeof dados !== "object" || !dados.Servicos) {
      return res.status(400).json({ status: "erro", erro: "JSON do mapa inválido (faltou 'Servicos')" });
    }

    const placeId = String(dados.PlaceId || "");
    const universeId = String(dados.UniverseId || "");

    if (!/^\d+$/.test(placeId) || !/^\d+$/.test(universeId)) {
      return res.status(400).json({ status: "erro", erro: "PlaceId ou UniverseId ausentes ou inválidos." });
    }

    const apiKey = String(dados.ApiKey || "");
    if (apiKey.length < 10) {
      return res.status(400).json({ status: "erro", erro: "ApiKey inválida ou vazia." });
    }

    const { xml, totalItens } = gerarXml(dados.Servicos);
    const envio = await publicarNoRoblox(universeId, placeId, apiKey, xml);

    if (!envio.ok) {
      let dica = "Erro desconhecido retornado pela Roblox.";
      if (envio.status === 401 || envio.status === 403) {
        dica = "Sem autorização (401/403). Na sua API Key (create.roblox.com): 1) Coloque '0.0.0.0/0' nos Allowed IPs. 2) Dê permissão em Universe > selecione a sua Experiência > marque 'Publish'.";
      } else if (envio.status === 404) {
        dica = "PlaceId ou UniverseId não encontrados. Verifique os números informados.";
      }

      return res.status(400).json({
        status: "erro_publicar",
        erro: envio.texto,
        httpRoblox: envio.status,
        dica,
        itens: totalItens,
      });
    }

    return res.status(200).json({
      status: "publicado",
      nome: dados.Nome || "sem-nome",
      versaoRoblox: envio.json ? envio.json.versionNumber : "publicado",
      itens: totalItens,
      tamanhoXML: xml.length,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e.message || e) });
  }
                                                                                                                    }
