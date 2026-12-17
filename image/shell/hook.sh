# TabShell: when a command isn't found in bash or zsh, the page offers a corrected command to run.
# The typed words go to the page as base64 in OSC 7777; nothing leaves the page.
__tabshell_assist() {
  [ -t 2 ] && printf '\033]7777;assist;%s\007' "$(printf '%s' "$*" | base64 | tr -d '\n')" >&2
}
command_not_found_handle() {
  __tabshell_assist "$@"
  printf '%s: command not found\n' "$1" >&2
  return 127
}
command_not_found_handler() { command_not_found_handle "$@"; }

# Only send status and short, printable prompt metadata, never command text.
__tabshell_prompt() {
  local rc=$? folder=${PWD##*/} branch
  branch=$(command git symbolic-ref -q --short HEAD 2>/dev/null)
  case "$folder" in *[!A-Za-z0-9._-]*) folder='?';; esac
  case "$branch" in *[!A-Za-z0-9._/-]*) branch='?';; esac
  printf '\033]7777;next;%d;%s;%s\007' "$rc" "${folder:-?}" "${branch:-?}" >&2
}
if [ -n "$ZSH_VERSION" ]; then
  autoload -Uz add-zsh-hook
  add-zsh-hook precmd __tabshell_prompt
elif [ -n "$BASH_VERSION" ]; then
  case "${PROMPT_COMMAND-}" in
    *__tabshell_prompt*) ;;
    *) PROMPT_COMMAND="__tabshell_prompt${PROMPT_COMMAND:+; $PROMPT_COMMAND}";;
  esac
fi
