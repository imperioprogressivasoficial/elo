---
name: Expo notifications
description: Local notification support and Expo Go limitations for this mobile app.
---

Alarmes de cuidado usam notificações locais agendadas; push remoto não faz parte do contrato e o Expo Go pode limitar recursos avançados de notificações.

**Why:** O app precisa funcionar sem serviço externo e não deve prometer entrega com o aplicativo encerrado.

**How to apply:** Preserve a configuração local de permissões, canais e agendamento; trate o Expo Go como ambiente de preview e valide alarmes nativos em um dispositivo ou build apropriado.