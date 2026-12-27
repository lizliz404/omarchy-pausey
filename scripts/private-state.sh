#!/bin/sh
set -eu

# Enforce owner-only creation permissions (0700 dirs, 0600 files) from the
# first syscall — never creating stateDir or replacement files under a
# permissive caller umask.
umask 077

MAX_STATE_BYTES=4194304

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[ $# -eq 3 ] || fail "invalid_args"

action=$1
state_dir=$2
state_path=$3

# Paths must be absolute, non-root, and state_path must be a direct child of state_dir.
case "$state_dir" in
  /*) ;;
  *) fail "invalid_state_dir" ;;
esac
[ "$state_dir" != "/" ] || fail "invalid_state_dir"

case "$state_path" in
  "$state_dir"/*)
    rel_name=${state_path#"$state_dir"/}
    case "$rel_name" in
      ""|*/*|.|..) fail "invalid_state_path" ;;
    esac
    ;;
  *) fail "invalid_state_path" ;;
esac

me=$(id -u) || fail "uid_lookup_failed"

ensure_parent() {
  parent=$(dirname -- "$state_dir")
  if [ ! -e "$parent" ]; then
    mkdir -p -- "$parent" || fail "parent_mkdir_failed"
  fi
  [ -d "$parent" ] || fail "parent_not_directory"
}

prepare_dir() {
  ensure_parent

  if [ -L "$state_dir" ]; then
    fail "symlink_state_dir"
  fi

  if [ ! -e "$state_dir" ]; then
    mkdir -m 0700 -- "$state_dir" || fail "state_dir_mkdir_failed"
  elif [ ! -d "$state_dir" ]; then
    fail "state_dir_not_directory"
  fi

  [ ! -L "$state_dir" ] || fail "symlink_state_dir"
  [ -d "$state_dir" ] || fail "state_dir_not_directory"

  dir_uid=$(stat -c '%u' -- "$state_dir" 2>/dev/null) || fail "state_dir_stat_failed"
  [ "$dir_uid" = "$me" ] || fail "state_dir_wrong_owner"

  # 5-digit octal 00700 clears any inherited setuid/setgid/sticky bits on GNU chmod.
  chmod 00700 -- "$state_dir" 2>/dev/null || fail "state_dir_chmod_failed"

  dir_mode=$(stat -c '%a' -- "$state_dir" 2>/dev/null) || fail "state_dir_stat_failed"
  [ "$dir_mode" = "700" ] || fail "state_dir_mode_mismatch"
}

prepare_existing_file() {
  if [ -L "$state_path" ]; then
    fail "symlink_state_file"
  fi

  if [ ! -e "$state_path" ]; then
    return 0
  fi

  [ -f "$state_path" ] || fail "state_file_not_regular"

  file_uid=$(stat -c '%u' -- "$state_path" 2>/dev/null) || fail "state_file_stat_failed"
  [ "$file_uid" = "$me" ] || fail "state_file_wrong_owner"

  file_links=$(stat -c '%h' -- "$state_path" 2>/dev/null) || fail "state_file_stat_failed"
  [ "$file_links" = "1" ] || fail "state_file_hardlinked"

  chmod 00600 -- "$state_path" 2>/dev/null || fail "state_file_chmod_failed"

  file_mode=$(stat -c '%a' -- "$state_path" 2>/dev/null) || fail "state_file_stat_failed"
  [ "$file_mode" = "600" ] || fail "state_file_mode_mismatch"
}

case "$action" in
  load)
    prepare_dir
    prepare_existing_file
    if [ -f "$state_path" ]; then
      file_size=$(stat -c '%s' -- "$state_path" 2>/dev/null) || fail "state_file_stat_failed"
      [ "$file_size" -le "$MAX_STATE_BYTES" ] || fail "state_file_too_large"
      cat -- "$state_path" || fail "state_file_read_failed"
    fi
    ;;

  write)
    prepare_dir
    prepare_existing_file

    tmp_file=""
    cleanup() {
      if [ -n "$tmp_file" ] && [ -e "$tmp_file" ]; then
        rm -f -- "$tmp_file" || true
      fi
    }
    trap cleanup EXIT HUP INT TERM

    tmp_file=$(mktemp -- "$state_dir/.state.json.tmp.XXXXXX") || fail "tmp_mktemp_failed"
    [ ! -L "$tmp_file" ] && [ -f "$tmp_file" ] || fail "tmp_not_regular"
    chmod 00600 -- "$tmp_file" 2>/dev/null || fail "tmp_chmod_failed"
    tmp_mode=$(stat -c '%a' -- "$tmp_file" 2>/dev/null) || fail "tmp_stat_failed"
    [ "$tmp_mode" = "600" ] || fail "tmp_mode_mismatch"

    cat > "$tmp_file" || fail "tmp_write_failed"

    [ -s "$tmp_file" ] || fail "tmp_empty_payload"
    tmp_size=$(stat -c '%s' -- "$tmp_file" 2>/dev/null) || fail "tmp_stat_failed"
    [ "$tmp_size" -le "$MAX_STATE_BYTES" ] || fail "tmp_payload_too_large"
    tmp_mode=$(stat -c '%a' -- "$tmp_file" 2>/dev/null) || fail "tmp_stat_failed"
    [ "$tmp_mode" = "600" ] || fail "tmp_mode_mismatch"

    [ ! -L "$state_path" ] || fail "symlink_state_file"
    mv -f -T -- "$tmp_file" "$state_path" || fail "state_replace_failed"
    tmp_file=""

    [ ! -L "$state_path" ] && [ -f "$state_path" ] || fail "state_post_verify_failed"
    post_uid=$(stat -c '%u' -- "$state_path" 2>/dev/null) || fail "state_post_stat_failed"
    [ "$post_uid" = "$me" ] || fail "state_post_wrong_owner"
    post_links=$(stat -c '%h' -- "$state_path" 2>/dev/null) || fail "state_post_stat_failed"
    [ "$post_links" = "1" ] || fail "state_post_hardlinked"
    post_mode=$(stat -c '%a' -- "$state_path" 2>/dev/null) || fail "state_post_stat_failed"
    [ "$post_mode" = "600" ] || fail "state_post_mode_mismatch"
    ;;

  *)
    fail "invalid_action"
    ;;
esac
