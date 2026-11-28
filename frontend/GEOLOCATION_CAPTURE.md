# Geolocalização na captura offline

## O que foi alterado

- A captura em `app/page.tsx` agora obtém latitude e longitude pela API nativa
  `navigator.geolocation.getCurrentPosition`.
- A solicitação usa alta precisão, timeout de 5 segundos e não reutiliza
  posições armazenadas em cache.
- A localização é solicitada enquanto a imagem é analisada. As coordenadas
  obtidas são incluídas no registro local em `insertDetection`.
- Se a API não estiver disponível, a solicitação falhar, expirar ou a permissão
  for negada, a captura continua e salva `0.0` para latitude e longitude.
- A interface mostra, abaixo da fila de envio, o status da localização da
  captura mais recente, sem exibir detalhes de erro de permissão.
- A guarda `if (!isMounted)` e a paleta escura existente foram mantidas.

## Comportamento offline

O GPS não é requisito para salvar uma detecção. A resposta de geolocalização
termina em até 5 segundos; quando não há coordenadas disponíveis, o fluxo usa
os valores padrão e prossegue com o salvamento local e a fila de sincronização.
