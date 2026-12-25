(require-builtin steel/random as rand::)
(require (prefix-in helix. "helix/commands.scm"))
(require (prefix-in helix.static. "helix/static.scm"))

(require "wakatime/wakatime.scm")
(require "notify/notify.scm")
(require "vim-hx/init.scm")
(require "modeline/modeline.scm")

(require "smooth-scroll/smooth-scroll.scm")

(require "scooter/scooter.scm")
(require "steel-pty/term.scm")

(require "forest/forest.scm")
(require "oil/oil.scm")
(require "oil/oil-notify.scm")

(require "streal/streal.scm")

(require "fake-warp/fake-warp.scm")
(require "helix-file-watcher/file-watcher.scm")

;; Make sure to put these AFTER your lsp configs in steel so that the document is reloaded with the LSP
;; register the modeline to automatically run on save/open
(modeline-enable)

;; this steel function refreshes the modeline, you can bind a key to call it manually in your helix/init.scm or config.toml
(provide refresh-modeline)

(install-fake-warp!)
;; To start the watcher on the current directory
;(spawn-watcher)

; Skip mode-switch animation, keep cursor-movement animation.
;(install-fake-warp! #:mode-switch #f)

; Only mode-switch, no cursor-movement animation.
;(install-fake-warp! #:selection-change #f)

;; Optional: which side the tree renders on ('left by default)
;; (forest-configure! side)
;;(forest-configure! 'left)

;; Optional: display messages as notify.hx popups.
;; Install notify.hx (see README) and uncomment the next line.
;; (require "oil/oil-notify.scm")

;; Optional: set defaults (both #false by default)
;; (oil-configure! show-dotfiles show-git-ignored)
(oil-configure! #false #false)

;; Add this to your init.scm
(set-vim-keybindings!)

;; Picking one from the possible themes
(define possible-themes '("ayu_mirage" "tokyonight_storm" "catppuccin_macchiato"))

(define (select-random lst)
  (let ([index (rand::rng->gen-range 0 (length lst))]) (list-ref lst index)))

(define (randomly-pick-theme options)
  ;; Randomly select the theme from the possible themes list
  (helix.theme (select-random options)))

(randomly-pick-theme possible-themes)
