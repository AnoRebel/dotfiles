def "parse vars" [] {
  $in | from csv --noheaders --no-infer | rename 'op' 'name' 'value'
}

def --env "update-env" [] {
  for $var in $in {
    if $var.op == "set" {
      if ($var.name =~ '(?i)^path$') {
        $env.PATH = ($var.value | split row (char esep))
      } else {
        load-env {($var.name): $var.value}
      }
    } else if $var.op == "hide" {
      try { hide-env $var.name }
    }
  }
}
export-env {
  let deactivation_ops = if "__MISE_DIFF" in $env {
    try {
      with-env { MISE_SHELL: "nu", __MISE_RESET: "1" } { ^"/home/ano/.local/bin/mise" deactivate }
      | parse vars
      | where name != "__MISE_ORIG_PATH"
    } catch {
      []
    }
  } else {
    []
  }
  $deactivation_ops | update-env
  $env.__MISE_ORIG_PATH = r#'/home/ano/.nix-profile/bin:/nix/var/nix/profiles/default/bin:/home/ano/.yarn/bin:/home/ano/.config/yarn/global/node_modules/.bin:/home/ano/.local/share/bob/nvim-bin:/home/ano/.turso:/home/ano/.deno/bin:/home/ano/.nub/bin:/home/ano/.bun/bin:/home/ano/.cargo/bin:/home/ano/.duckdb/cli/latest:/home/ano/.local/share/mise/shims:/home/ano/.local/bin:/usr/bin:/usr/local/bin:/bin:/usr/local/sbin:/usr/local/bin:/usr/bin:/usr/local/go/bin:/usr/lib/dart/bin:/home/ano/go/bin:/home/ano/.dotnet/tools:/home/ano/flutter/bin:/var/lib/flatpak/exports/bin:/usr/bin/site_perl:/usr/bin/vendor_perl:/usr/bin/core_perl:/usr/lib/rustup/bin'#
$env.PATH = (r#'/home/ano/.local/share/mise/shims:/home/ano/.nix-profile/bin:/nix/var/nix/profiles/default/bin:/home/ano/.yarn/bin:/home/ano/.config/yarn/global/node_modules/.bin:/home/ano/.local/share/bob/nvim-bin:/home/ano/.turso:/home/ano/.deno/bin:/home/ano/.nub/bin:/home/ano/.bun/bin:/home/ano/.cargo/bin:/home/ano/.duckdb/cli/latest:/home/ano/.local/bin:/usr/bin:/usr/local/bin:/bin:/usr/local/sbin:/usr/local/bin:/usr/bin:/usr/local/go/bin:/usr/lib/dart/bin:/home/ano/go/bin:/home/ano/.dotnet/tools:/home/ano/flutter/bin:/var/lib/flatpak/exports/bin:/usr/bin/site_perl:/usr/bin/vendor_perl:/usr/bin/core_perl:/usr/lib/rustup/bin'# | split row (char esep))

  $env.MISE_SHELL = "nu"
  let mise_hook = {
    condition: { "MISE_SHELL" in $env }
    code: { mise_hook }
  }
  add-hook hooks.pre_prompt $mise_hook
  add-hook hooks.env_change.PWD $mise_hook
}

def --env add-hook [field: cell-path new_hook: any] {
  let field = $field | split cell-path | update optional true | into cell-path
  let old_config = $env.config? | default {}
  let old_hooks = $old_config | get $field | default []
  $env.config = ($old_config | upsert $field ($old_hooks ++ [$new_hook]))
}

# `main` is a Nushell command, so the external completer that `mise completion nu`
# installs never sees `mise <Tab>`. Ask mise for the candidates instead.
def "nu-complete mise" [context: string] {
  let out = (try { ^"/home/ano/.local/bin/mise" __complete_word__ --shell nu --line $context | complete } catch { null })
  if $out == null or $out.exit_code != 0 { return null }
  let marker = "\u{1}"
  let lines = ($out.stdout | lines | where {|l| $l != "" })
  let wants_paths = ($lines | any {|l| $l | str starts-with $marker })
  let candidates = (
    $lines
    | where {|l| not ($l | str starts-with $marker) }
    | each {|l|
      let parts = ($l | split row (char tab))
      {
        value: ($parts | get 0)
        description: (if ($parts | length) > 1 { $parts | get 1 } else { "" })
      }
    }
  )
  if ($candidates | is-empty) and $wants_paths { null } else { $candidates }
}

export def --env --wrapped main [command?: string@"nu-complete mise", --help, ...rest: string@"nu-complete mise"] {
  let commands = ["deactivate", "shell", "sh"]

  if ($command == null) {
    ^"/home/ano/.local/bin/mise"
  } else if ($command == "activate") {
    $env.MISE_SHELL = "nu"
  } else if ($command in $commands) {
    ^"/home/ano/.local/bin/mise" $command ...$rest
    | parse vars
    | update-env
  } else {
    ^"/home/ano/.local/bin/mise" $command ...$rest
  }
}

def --env mise_hook [] {
  ^"/home/ano/.local/bin/mise" hook-env -s nu
    | parse vars
    | update-env
}

