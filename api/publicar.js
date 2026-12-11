export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(200).json({ status: "online" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { UniverseId, PlaceId, ApiKey, Nome } = dados || {};

    if (!UniverseId || !PlaceId || !ApiKey) {
      return res.status(400).json({ status: "erro", erro: "Faltou UniverseId, PlaceId ou ApiKey" });
    }

    let contador = 0;
    let totalItens = 0;
    const novoId = () => "RBX" + (++contador).toString(16).toUpperCase().padStart(32, "0");

    const esc = (s) =>
      String(s)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const n = (v) => (Number.isFinite(v) ? v : 0);
    const c255 = (v) => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255);
    const packColor = (r, g, b) => ((255 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)) >>> 0;

    const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize"]);
    const CONTENT = new Set(["MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon"]);
    const IGNORAR_CLASSES = new Set(["Camera", "Terrain", "Player", "PlayerGui", "Backpack", "PlayerScripts"]);
    const SERVICOS = [
      "Workspace", "Lighting", "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService",
      "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "Teams",
    ];

    const cframeXml = (nome, c) =>
      `<CoordinateFrame name="${nome}"><X>${n(c[0])}</X><Y>${n(c[1])}</Y><Z>${n(c[2])}</Z>` +
      `<R00>${n(c[3])}</R00><R01>${n(c[4])}</R01><R02>${n(c[5])}</R02>` +
      `<R10>${n(c[6])}</R10><R11>${n(c[7])}</R11><R12>${n(c[8])}</R12>` +
      `<R20>${n(c[9])}</R20><R21>${n(c[10])}</R21><R22>${n(c[11])}</R22></CoordinateFrame>`;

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

      if (["Script", "LocalScript", "ModuleScript"].includes(classe)) {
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

    const mapa = dados.Servicos || {};
    const servicosXml = SERVICOS
      .filter((nome) => mapa[nome] || nome === "Workspace")
      .map((nome) => item({ ...(mapa[nome] || {}), Nome: nome, Servico: nome }, null, nome))
      .join("\n");

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
${servicosXml}
</roblox>`;

    const base = `https://apis.roblox.com/universes/v1/${UniverseId}/places/${PlaceId}/versions`;

    const xmlMinimo = `<?xml version="1.0" encoding="utf-8"?>
<roblox version="4"><Item class="Workspace" referent="RBX0"><Properties><string name="Name">Workspace</string></Properties></Item></roblox>`;

    // Tenta de formas diferentes pra descobrir o que a Roblox aceita
    const tentativas = [
      { id: "xml-pub", tipo: "Published", ct: "application/xml", corpo: xml },
      { id: "bin-pub", tipo: "Published", ct: "application/octet-stream", corpo: xml },
      { id: "xml-saved", tipo: "Saved", ct: "application/xml", corpo: xml },
      { id: "min-saved", tipo: "Saved", ct: "application/xml", corpo: xmlMinimo },
    ];

    const resultados = [];
    for (const t of tentativas) {
      const r = await fetch(`${base}?versionType=${t.tipo}`, {
        method: "POST",
        headers: { "x-api-key": ApiKey, "Content-Type": t.ct },
        body: t.corpo,
      });
      const texto = await r.text();
      resultados.push({ id: t.id, status: r.status, corpo: texto.slice(0, 300) });

      if (r.ok) {
        if (t.tipo === "Published" && t.corpo === xml) {
          return res.status(200).json({
            status: "publicado",
            via: t.id,
            nome: Nome || "sem-nome",
            itens: totalItens,
            tamanhoXML: xml.length,
          });
        }
        return res.status(200).json({
          status: "salvo_nao_publicado",
          via: t.id,
          aviso:
            t.id === "min-saved"
              ? "So o arquivo minimo passou: o problema esta no XML do mapa"
              : "Passou como Saved, mas nao como Published",
          tentativas: resultados,
        });
      }
    }

    return res.status(400).json({
      status: "erro_publicar",
      resumo: resultados.map((r) => `${r.id}:${r.status}`).join(" "),
      itens: totalItens,
      tamanhoXML: xml.length,
      tentativas: resultados,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e) });
  }
}
