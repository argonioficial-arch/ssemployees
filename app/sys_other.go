//go:build !windows

package main

import "fmt"

func message(t string) { fmt.Println(t) }
func uninstall()       {}
