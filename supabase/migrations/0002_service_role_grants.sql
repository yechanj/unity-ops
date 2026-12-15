-- 비밀 키(service_role)가 public 스키마를 쓸 수 있도록 권한 부여
-- (최근 Supabase 프로젝트는 새 테이블 권한을 자동으로 주지 않음)
-- 시드 스크립트와 관리자 화면의 매장 계정 생성/비번 초기화에 필요
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
