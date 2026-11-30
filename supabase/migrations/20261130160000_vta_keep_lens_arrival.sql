-- VTA (lente chegou, aguardando a armação do cliente): a chegada da lente não pode ser apagada.
-- O gatilho antigo zerava lens_arrived_at sempre que a OS voltava para "aguardando_lentes",
-- inclusive quando o bipe F6 levava a OS para VTA vindo de Pronto/Montagem. Resultado: a OS
-- parecia ainda esperando lente e continuava nos atrasados.
begin;

create or replace function public.stamp_lens_arrival()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'aguardando_lentes' and new.status <> 'aguardando_lentes' and new.status <> 'cancelado' then
      new.lens_arrived_at := coalesce(new.lens_arrived_at, now());
    end if;
    -- Voltar a esperar lente apaga a chegada, exceto no VTA: lá a lente já está na gaveta.
    if new.status = 'aguardando_lentes' and coalesce(new.frame_state, '') <> 'vta' then
      new.lens_arrived_at := null;
    end if;
  end if;
  return new;
end;
$$;

-- Corrige as OS que foram bipadas em VTA e perderam a chegada da lente por causa do gatilho antigo.
-- Usa a data do próprio bipe registrado no histórico. Só preenche o que está vazio.
do $$
begin
  perform set_config('app.status_write', 'on', true);
  update public.service_orders o
     set lens_arrived_at = h.created_at
    from (
      select distinct on (order_id) order_id, created_at
        from public.order_status_history
       where note like '%[VTA · lente chegou, aguardando armação]%'
       order by order_id, created_at desc
    ) h
   where h.order_id = o.id
     and o.status = 'aguardando_lentes'
     and o.frame_state = 'vta'
     and o.lens_arrived_at is null;
  perform set_config('app.status_write', 'off', true);
end;
$$;

commit;
