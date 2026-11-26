-- Votación del MVP con candidatos elegidos por el administrador (4 o 5 jugadores) en vez de todos los que jugaron.
-- candidates = ids de jugadores; null = votaciones anteriores a este cambio (se vota entre todos los que jugaron).

alter table public.mvp_polls
  add column candidates text[] check (candidates is null or cardinality(candidates) >= 2);

-- Votar: si la votación tiene candidatos, solo vale uno de ellos; si no, rige la regla de siempre (que jugara el partido)
create or replace function public.vote_mvp(p_poll bigint, p_player text, p_voter text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lineup jsonb;
  v_candidates text[];
  v_ffcm text;
begin
  if length(p_voter) < 16 or length(p_voter) > 64 then
    raise exception 'Votante no válido';
  end if;

  select m.lineup, p.candidates into v_lineup, v_candidates
  from public.mvp_polls p join public.matches m on m.id = p.match_id
  where p.id = p_poll and p.status = 'open' and p.opened_at > now() - interval '48 hours';
  if not found then
    raise exception 'La votación no está abierta';
  end if;

  if v_candidates is not null then
    if not (p_player = any (v_candidates)) then
      raise exception 'Ese jugador no es candidato';
    end if;
  else
    select ffcm into v_ffcm from public.players where id = p_player;
    if v_ffcm is null or not (
      exists (select 1 from jsonb_array_elements(v_lineup -> 'starters') s where s ->> 1 = v_ffcm)
      or exists (select 1 from jsonb_array_elements(v_lineup -> 'subs') s where s ->> 'in' = v_ffcm)
    ) then
      raise exception 'Ese jugador no jugó el partido';
    end if;
  end if;

  insert into public.mvp_votes (poll_id, player_id, voter) values (p_poll, p_player, p_voter);
exception
  when unique_violation then raise exception 'Ya has votado en esta votación';
end;
$$;
