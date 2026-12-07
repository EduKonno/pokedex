# Pokédex Scanner PWA

Progressive Web App (PWA) com visual interativo de **Pokédex clássica** que abre a câmera do aparelho, identifica qualquer Pokémon a partir de uma foto usando a **Gemini Vision API (Free Tier)** e exibe todas as informações diretamente da **PokéAPI**.

## Funcionalidades

- **Design autêntico de Pokédex**: carcaça vermelha responsiva (tela cheia no celular), lente azul interativa com pulsação, 3 LEDs de status, visor LCD retrô verde e D-Pad funcional (muda abas e navega `±1` na Pokédex).
- **Câmera ao vivo + Galeria**: alternância entre câmera traseira/frontal, mira estilo Pokédex, animação de laser durante o escaneamento e envio de fotos da galeria.
- **Reconhecimento com IA (Gemini Vision Free Tier)**: identifica cartas TCG, pelúcias, bonecos, desenhos e telas, gerando descrição em português e nota visual.
- **Fallback completo sem API**: busca instantânea entre todos os 1.025 Pokémon (por nome ou número) e seleção manual caso ainda não tenha inserido a chave do Gemini.
- **Ficha completa do Pokémon**:
  - Arte oficial, forma **Shiny ✨** e alternância com a foto tirada por você.
  - **Voz da Pokédex (TTS)** em PT-BR + **som original (cry)** do Pokémon.
  - **Atributos base (Stats)** com barras coloridas e **fraquezas, resistências e imunidades** de tipo calculadas automaticamente.
  - **Cadeia de evolução** clicável com requisitos de evolução.
- **Histórico offline**: salva os Pokémon escaneados com miniatura da foto localmente no aparelho (`localStorage`).
- **PWA instalável**: manifesto, ícones PNG/SVG e Service Worker com cache offline para dados e sprites já consultados.

## Como rodar localmente

```bash
npm install
npm run dev
```

Para configurar a chave gratuita da Gemini API (sem precisar de cartão de crédito):
1. Acesse [Google AI Studio](https://aistudio.google.com/apikey) e crie uma API Key.
2. Cole a chave clicando no ícone de **Configurações (⚙)** dentro da Pokédex **ou** crie um arquivo `.env` na raiz do projeto baseado no `.env.example`:

```env
VITE_GEMINI_API_KEY=sua_chave_aqui
```

## Publicação gratuita no GitHub Pages

O repositório já vem configurado com deploy automático em [.github/workflows/deploy.yml](.github/workflows/deploy.yml):

1. Suba o projeto para um repositório público no GitHub (branch `main`).
2. No GitHub, acesse **Settings → Pages → Build and deployment → Source** e selecione **GitHub Actions**.
3. A cada push na `main`, o PWA será publicado automaticamente em `https://<seu-usuario>.github.io/<nome-do-repo>/` com HTTPS (câmera e instalação PWA prontos para celular).
