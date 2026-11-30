# TabShell's nushell setup (vendor autoload). When a command isn't found, the page offers a corrected
# command (OSC 7777, base64 of the command). A hook you set yourself wins.
$env.config.show_banner = false
if ($env.config.hooks.command_not_found? | is-empty) {
    $env.config.hooks.command_not_found = {|cmd|
        if (is-terminal --stderr) { print --stderr --no-newline $"\e]7777;assist;($cmd | encode base64)\u{7}" }
        null
    }
}
