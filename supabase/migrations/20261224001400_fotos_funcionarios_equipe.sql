-- Foto do funcionário (Cadastro de Funcionários): quem é da mesma empresa pode ver (RH, Central de Metas, Reuniões, telas
-- da operação). Enviar/apagar continua só pela função do cadastro.
drop policy if exists funcionarios_fotos_equipe on storage.objects;
create policy funcionarios_fotos_equipe on storage.objects for select to authenticated
using (bucket_id = 'funcionarios-fotos'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and public.eh_membro_empresa(((storage.foldername(name))[1])::uuid));
