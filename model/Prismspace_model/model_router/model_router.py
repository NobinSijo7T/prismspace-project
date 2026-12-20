# Copyright 2026 Prism AI Labs.
# SPDX-License-Identifier: Apache-2.0
from ...training.trainer import TabularTrainer
class ModelRouter(TabularTrainer):
    def __init__(self, output_dir, seed=42): super().__init__("provider", "classification", output_dir, seed)
