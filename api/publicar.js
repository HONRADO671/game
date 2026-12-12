export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "25mb", // Suporta mapas com muitos blocos/scripts
    },
  },
};

export default async function handler(req, res) {
  // Verificação de saúde da rota
  if (req.method !== "POST") {
    return res.status(200).json({ status: "online", mensagem: "API de publicação ativa" });
  }

  try {
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { UniverseId, PlaceId, ApiKey, Nome } = dados || {};

    if (!UniverseId || !PlaceId || !ApiKey) {
      return res.status(400).json({
        status: "erro",
        detalhes: "Faltou UniverseId, PlaceId ou ApiKey no corpo da requisição.",
      });
    }

    let contador = 10;
    let totalItens = 0;
    const novoId = () => "RBX" + (++contador).toString(16).toUpperCase().padStart(16, "0");

    // Limpa caracteres de controle proibidos em XML
    const esc = (s) =>
      String(s || "")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");

    const n = (v) => (Number.isFinite(v) ? v : 0);
    const c255 = (v) => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255);
    const packColor = (r, g, b) => ((255 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)) >>> 0;

    const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize"]);
    const CONTENT = new Set(["MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon"]);
    const IGNORAR_CLASSES = new Set(["Camera", "Terrain", "Player", "PlayerGui", "Backpack", "PlayerScripts"]);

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
        if (!v || nome.startsWith("@") || (ehParte && nome === "CFrame")) continue;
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
              p += CONTENT.has(nome)
                ? `<Content name="${nome}"><url>${esc(x)}</url></Content>`
                : `<string name="${nome}">${esc(x)}</string>`;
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

    const serializarItem = (obj) => {
      if (!obj || (obj.Propriedades && obj.Propriedades["@StudioFusionSistema"])) return "";
      let classe = obj.Classe || "Folder";
      if (IGNORAR_CLASSES.has(classe)) return "";

      totalItens++;
      const filhos = (obj.Filhos || []).map(serializarItem).join("");
      return `<Item class="${esc(classe)}" referent="${novoId()}"><Properties>${propsXml(obj, classe)}</Properties>${filhos}</Item>`;
    };

    const mapa = dados.Servicos || {};

    // 1. Filhos do Workspace (com o nó Terrain obrigatório)
    const workspaceFilhos = (mapa["Workspace"]?.Filhos || []).map(serializarItem).join("\n");
    const terrainXml = `<Item class="Terrain" referent="RBX_TERRAIN"><Properties><string name="Name">Terrain</string><bool name="CanCollide">true</bool></Properties></Item>`;

    // 2. Outros Serviços essenciais
    const outrosServicos = [
      "Lighting",
      "ReplicatedStorage",
      "ServerScriptService",
      "ServerStorage",
      "StarterGui",
      "StarterPack",
      "StarterPlayer",
      "SoundService",
    ]
      .filter((s) => mapa[s])
      .map((s) => {
        const filhos = (mapa[s].Filhos || []).map(serializarItem).join("\n");
        return `<Item class="${s}" referent="${novoId()}"><Properties><string name="Name">${s}</string></Properties>${filhos}</Item>`;
      })
      .join("\n");

    // 3. Montagem do arquivo .RBXLX compatível com a engine da Roblox
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <External>nil</External>
  <Item class="Workspace" referent="RBX_WORKSPACE">
    <Properties>
      <string name="Name">Workspace</string>
      <bool name="FilteringEnabled">true</bool>
    </Properties>
    ${terrainXml}
    ${workspaceFilhos}
  </Item>
  ${outrosServicos}
</roblox>`;

    const url = `https://apis.roblox.com/universes/v1/${UniverseId}/places/${PlaceId}/versions?versionType=Published`;

    // Envio para a Roblox Open Cloud
    const robloxRes = await fetch(url, {
      method: "POST",
      headers: {
        "x-api-key": String(ApiKey).trim(),
        "Content-Type": "application/xml",
      },
      body: xml,
    });

    const respostaRoblox = await robloxRes.text();

    if (!robloxRes.ok) {
      return res.status(400).json({
        status: "erro_roblox",
        codigoHttp: robloxRes.status,
        detalheRoblox: respostaRoblox,
        dica:
          robloxRes.status === 401 || robloxRes.status === 403
            ? "API Key sem permissão ou com IP bloqueado na Roblox Open Cloud."
            : "Verifique se UniverseId e PlaceId estão corretos e pertencem à mesma experiência.",
      });
    }

    return res.status(200).json({
      status: "publicado",
      nome: Nome || "sem-nome",
      itens: totalItens,
      respostaRoblox: respostaRoblox,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e.message || e) });
  }
}
