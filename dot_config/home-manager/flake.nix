{
  description = "ano home";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

    home-manager = {
      url = "github:nix-community/home-manager";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    yazelix = {
      url = "github:luccahuguet/yazelix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = inputs @ { self, nixpkgs, home-manager, yazelix }:
  let
    system = "x86_64-linux"; # stdenv.hostPlatform.system
  in {
    homeConfigurations.ano =
      home-manager.lib.homeManagerConfiguration {
        # useUserPackages = true;

        pkgs = import nixpkgs {
          inherit system;
        };

        extraSpecialArgs = { inherit inputs; };

        modules = [
          yazelix.homeManagerModules.default

          ./home.nix
        ];
      };
  };
}
